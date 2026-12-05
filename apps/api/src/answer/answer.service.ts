import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import type { AskResponse } from "@study/shared";
import { KbService } from "../kb/kb.service.js";
import { ANSWER_PROVIDER, type AnswerProvider } from "../llm/llm.types.js";
import { verifyQuotes } from "./quotes.js";

@Injectable()
export class AnswerService {
  constructor(
    private readonly kb: KbService,
    @Inject(ANSWER_PROVIDER) private readonly provider: AnswerProvider,
  ) {}

  async ask(kbId: string, question: string): Promise<AskResponse> {
    const documents = await this.kb.documentTexts(kbId);
    if (documents.length === 0) {
      throw new BadRequestException("Upload at least one document before asking");
    }

    const result = await this.provider.answer(documents, question);
    const { output, dropped } = verifyQuotes(
      result.output,
      documents.map((d) => d.text),
    );
    return { ...output, droppedQuotes: dropped, model: result.model, usage: result.usage };
  }
}
