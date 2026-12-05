import { Global, Module } from "@nestjs/common";
import { ClaudeProvider } from "./claude.provider.js";
import { ClaudeMediaProvider } from "./claude-media.provider.js";
import { ANSWER_PROVIDER, DOCUMENT_OCR, QUESTION_EXTRACTOR, REVIEW_PROVIDER, TOKEN_COUNTER } from "./llm.types.js";

@Global()
@Module({
  providers: [
    ClaudeProvider,
    ClaudeMediaProvider,
    { provide: ANSWER_PROVIDER, useExisting: ClaudeProvider },
    { provide: REVIEW_PROVIDER, useExisting: ClaudeProvider },
    { provide: TOKEN_COUNTER, useExisting: ClaudeProvider },
    { provide: QUESTION_EXTRACTOR, useExisting: ClaudeMediaProvider },
    { provide: DOCUMENT_OCR, useExisting: ClaudeMediaProvider },
  ],
  exports: [ANSWER_PROVIDER, REVIEW_PROVIDER, TOKEN_COUNTER, QUESTION_EXTRACTOR, DOCUMENT_OCR],
})
export class LlmModule {}
