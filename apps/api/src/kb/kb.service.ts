import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  KB_DOCUMENT_STATUSES,
  type KbDetail,
  type KbDocumentInfo,
  type KbSummary,
  type UploadDocumentResponse,
} from "@study/shared";
import { z } from "zod";
import type { Env } from "../env.js";
import {
  DOCUMENT_OCR,
  type DocumentOcr,
  type KbDocumentText,
  TOKEN_COUNTER,
  type TokenCounter,
} from "../llm/llm.types.js";
import { PipelineQueue } from "../pipeline/pipeline.queue.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { StorageService } from "../storage/storage.service.js";
import { detectKind, type ExtractedText, extractText } from "./text-extract.js";

export interface UploadedDocument {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

const documentInfoSelect = {
  id: true,
  filename: true,
  mimeType: true,
  tokenCount: true,
  status: true,
  error: true,
  createdAt: true,
} as const;

const DocumentStatus = z.enum(KB_DOCUMENT_STATUSES).catch("failed");

function toDocumentInfo(doc: {
  id: string;
  filename: string;
  mimeType: string;
  tokenCount: number;
  status: string;
  error: string | null;
  createdAt: Date;
}): KbDocumentInfo {
  return { ...doc, status: DocumentStatus.parse(doc.status), createdAt: doc.createdAt.toISOString() };
}

@Injectable()
export class KbService {
  private readonly logger = new Logger(KbService.name);
  private readonly maxTokens: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: PipelineQueue,
    @Inject(TOKEN_COUNTER) private readonly tokens: TokenCounter,
    @Inject(DOCUMENT_OCR) private readonly ocr: DocumentOcr,
    config: ConfigService<Env, true>,
  ) {
    this.maxTokens = config.get("KB_MAX_TOKENS", { infer: true });
  }

  async create(name: string): Promise<KbSummary> {
    const kb = await this.prisma.knowledgeBase.create({ data: { name } });
    return { id: kb.id, name: kb.name, createdAt: kb.createdAt.toISOString(), documentCount: 0, totalTokens: 0 };
  }

  async list(): Promise<KbSummary[]> {
    const kbs = await this.prisma.knowledgeBase.findMany({
      orderBy: { createdAt: "desc" },
      include: { documents: { select: { tokenCount: true } } },
    });
    return kbs.map((kb) => ({
      id: kb.id,
      name: kb.name,
      createdAt: kb.createdAt.toISOString(),
      documentCount: kb.documents.length,
      totalTokens: kb.documents.reduce((sum, d) => sum + d.tokenCount, 0),
    }));
  }

  async get(id: string): Promise<KbDetail> {
    const kb = await this.prisma.knowledgeBase.findUnique({
      where: { id },
      include: { documents: { select: documentInfoSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
    if (!kb) throw new NotFoundException("Knowledge base not found");
    return {
      id: kb.id,
      name: kb.name,
      createdAt: kb.createdAt.toISOString(),
      documentCount: kb.documents.length,
      totalTokens: kb.documents.reduce((sum, d) => sum + d.tokenCount, 0),
      maxTokens: this.maxTokens,
      documents: kb.documents.map(toDocumentInfo),
    };
  }

  async addDocument(kbId: string, file: UploadedDocument): Promise<UploadDocumentResponse> {
    await this.requireKb(kbId);
    const filename = path.basename(file.originalname);
    const kind = detectKind(file.mimetype, filename);
    if (!kind) {
      throw new UnsupportedMediaTypeException("Only PDF, DOCX, TXT and MD files are supported");
    }

    let extracted: ExtractedText;
    try {
      extracted = await extractText(kind, file.buffer);
    } catch (err) {
      this.logger.warn(`Text extraction failed for ${filename}: ${String(err)}`);
      throw new UnprocessableEntityException(`Could not read text from ${filename}`);
    }

    if (kind === "pdf" && extracted.scanned) {
      if (!this.ocr.configured) {
        throw new UnprocessableEntityException(
          `${filename} is a scanned PDF. Set ANTHROPIC_API_KEY in .env so it can be read.`,
        );
      }
      const doc = await this.store(kbId, filename, file, { text: "", tokenCount: 0, status: "processing" });
      try {
        await this.queue.add({ name: "kb-ocr", data: { documentId: doc.id } });
      } catch (err) {
        await this.prisma.kbDocument.update({
          where: { id: doc.id },
          data: { status: "failed", error: `Could not start reading the scanned PDF: ${String(err)}` },
        });
        throw err;
      }
      this.logger.log({ msg: "scanned pdf queued for ocr", kbId, documentId: doc.id, filename });
      return {
        document: toDocumentInfo(doc),
        totalTokens: await this.totalTokens(kbId),
        maxTokens: this.maxTokens,
        warning: "Scanned PDF: Claude is reading it now. This can take a few minutes.",
      };
    }

    if (!extracted.text) {
      throw new UnprocessableEntityException(`${filename} contains no extractable text`);
    }

    const tokenCount = await this.tokens.countTokens({ filename, text: extracted.text });
    const doc = await this.store(kbId, filename, file, { text: extracted.text, tokenCount, status: "ready" });
    const totalTokens = await this.totalTokens(kbId);
    const warning =
      totalTokens > this.maxTokens
        ? `This knowledge base is ${totalTokens.toLocaleString("en-US")} tokens, over the ${this.maxTokens.toLocaleString("en-US")} limit. Answers may be slower, costlier or less accurate.`
        : null;
    return { document: toDocumentInfo(doc), totalTokens, maxTokens: this.maxTokens, warning };
  }

  async retryDocument(kbId: string, docId: string): Promise<KbDocumentInfo> {
    const doc = await this.prisma.kbDocument.findFirst({ where: { id: docId, kbId }, select: { id: true } });
    if (!doc) throw new NotFoundException("Document not found");
    if (!this.ocr.configured) {
      throw new UnprocessableEntityException("Set ANTHROPIC_API_KEY in .env so scanned PDFs can be read.");
    }
    const { count } = await this.prisma.kbDocument.updateMany({
      where: { id: doc.id, status: "failed" },
      data: { status: "processing", error: null },
    });
    if (count === 0) throw new ConflictException("Only a document that failed can be tried again");
    try {
      await this.queue.add({ name: "kb-ocr", data: { documentId: doc.id } });
    } catch (err) {
      await this.prisma.kbDocument.update({
        where: { id: doc.id },
        data: { status: "failed", error: `Could not start reading the scanned PDF: ${String(err)}` },
      });
      throw err;
    }
    this.logger.log({ msg: "scanned pdf queued for ocr again", kbId, documentId: doc.id });
    return toDocumentInfo(
      await this.prisma.kbDocument.findUniqueOrThrow({ where: { id: doc.id }, select: documentInfoSelect }),
    );
  }

  async deleteDocument(kbId: string, docId: string): Promise<void> {
    const doc = await this.prisma.kbDocument.findFirst({ where: { id: docId, kbId } });
    if (!doc) throw new NotFoundException("Document not found");
    await this.prisma.kbDocument.delete({ where: { id: doc.id } });
    await this.storage.delete(doc.s3Key).catch((err: unknown) => {
      this.logger.warn(`Failed to delete ${doc.s3Key} from storage: ${String(err)}`);
    });
  }

  async documentTexts(kbId: string): Promise<KbDocumentText[]> {
    await this.requireKb(kbId);
    return this.prisma.kbDocument.findMany({
      where: { kbId, status: "ready" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { filename: true, text: true },
    });
  }

  private async store(
    kbId: string,
    filename: string,
    file: UploadedDocument,
    data: { text: string; tokenCount: number; status: "processing" | "ready" },
  ) {
    const s3Key = `kb/${kbId}/${randomUUID()}${path.extname(filename).toLowerCase()}`;
    await this.storage.put(s3Key, file.buffer, file.mimetype);
    try {
      return await this.prisma.kbDocument.create({
        data: { kbId, filename, mimeType: file.mimetype, s3Key, ...data },
        select: documentInfoSelect,
      });
    } catch (err) {
      await this.storage.delete(s3Key).catch(() => undefined);
      throw err;
    }
  }

  private async totalTokens(kbId: string): Promise<number> {
    const result = await this.prisma.kbDocument.aggregate({ where: { kbId }, _sum: { tokenCount: true } });
    return result._sum.tokenCount ?? 0;
  }

  private async requireKb(id: string): Promise<void> {
    const kb = await this.prisma.knowledgeBase.findUnique({ where: { id }, select: { id: true } });
    if (!kb) throw new NotFoundException("Knowledge base not found");
  }
}
