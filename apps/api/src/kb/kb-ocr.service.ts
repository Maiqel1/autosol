import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { HttpException, Inject, Injectable, Logger } from "@nestjs/common";
import { DOCUMENT_OCR, type DocumentOcr, TOKEN_COUNTER, type TokenCounter } from "../llm/llm.types.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { StorageService } from "../storage/storage.service.js";
import { cleanText } from "./text-extract.js";

const MAX_ERROR_CHARS = 500;

function describe(err: unknown): string {
  if (err instanceof HttpException) {
    const response = err.getResponse();
    if (typeof response === "object" && response !== null && "message" in response) {
      const message = (response as { message: unknown }).message;
      if (typeof message === "string") return message;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

@Injectable()
export class KbOcrService {
  private readonly logger = new Logger(KbOcrService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Inject(DOCUMENT_OCR) private readonly ocr: DocumentOcr,
    @Inject(TOKEN_COUNTER) private readonly tokens: TokenCounter,
  ) {}

  async run(documentId: string): Promise<void> {
    const doc = await this.prisma.kbDocument.findUnique({
      where: { id: documentId },
      select: { id: true, filename: true, s3Key: true, status: true },
    });
    if (!doc || doc.status !== "processing") return;

    const started = Date.now();
    const dir = await mkdtemp(path.join(tmpdir(), "study-ocr-"));
    try {
      const filePath = path.join(dir, "document.pdf");
      await this.storage.downloadToFile(doc.s3Key, filePath);
      const pdf = new Uint8Array(await readFile(filePath));
      const text = cleanText(
        await this.ocr.transcribePdf(pdf, (done, total) =>
          this.logger.log({ msg: "ocr progress", documentId, pages: `${done}/${total}` }),
        ),
      );
      if (!text) throw new Error("Claude found no text in this PDF");

      const tokenCount = await this.tokens.countTokens({ filename: doc.filename, text });
      await this.prisma.kbDocument.updateMany({
        where: { id: doc.id, status: "processing" },
        data: { text, tokenCount, status: "ready", error: null },
      });
      this.logger.log({ msg: "ocr finished", documentId, chars: text.length, tokenCount, ms: Date.now() - started });
    } catch (err) {
      const message = describe(err);
      this.logger.error({ msg: "ocr failed", documentId, error: message });
      await this.prisma.kbDocument.updateMany({
        where: { id: doc.id, status: "processing" },
        data: { status: "failed", error: `Could not read the scanned PDF: ${message}`.slice(0, MAX_ERROR_CHARS) },
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
