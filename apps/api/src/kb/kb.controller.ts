import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  CreateKbRequest,
  type KbDetail,
  type KbDocumentInfo,
  type KbSummary,
  type UploadDocumentResponse,
} from "@study/shared";
import { KbService, type UploadedDocument } from "./kb.service.js";

const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

@Controller("kb")
export class KbController {
  constructor(private readonly kb: KbService) {}

  @Post()
  create(@Body({ schema: CreateKbRequest }) body: CreateKbRequest): Promise<KbSummary> {
    return this.kb.create(body.name);
  }

  @Get()
  list(): Promise<KbSummary[]> {
    return this.kb.list();
  }

  @Get(":id")
  get(@Param("id") id: string): Promise<KbDetail> {
    return this.kb.get(id);
  }

  @Post(":id/documents")
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 }, defParamCharset: "utf8" }),
  )
  upload(
    @Param("id") id: string,
    @UploadedFile() file: UploadedDocument | undefined,
  ): Promise<UploadDocumentResponse> {
    if (!file) throw new BadRequestException('Send the document as multipart field "file"');
    return this.kb.addDocument(id, file);
  }

  @Post(":id/documents/:docId/retry")
  @HttpCode(HttpStatus.OK)
  retryDocument(@Param("id") id: string, @Param("docId") docId: string): Promise<KbDocumentInfo> {
    return this.kb.retryDocument(id, docId);
  }

  @Delete(":id/documents/:docId")
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDocument(@Param("id") id: string, @Param("docId") docId: string): Promise<void> {
    return this.kb.deleteDocument(id, docId);
  }
}
