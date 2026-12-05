import Anthropic, { AnthropicError, APIError } from "@anthropic-ai/sdk";
import { BadGatewayException, HttpException, HttpStatus, ServiceUnavailableException } from "@nestjs/common";

export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export class InvalidOutputError extends Error {}
export class OutputFailedTwiceError extends BadGatewayException {}

export function createClient(apiKey: string | undefined): Anthropic | null {
  return apiKey ? new Anthropic({ apiKey, maxRetries: 4 }) : null;
}

export function requireClient(client: Anthropic | null): Anthropic {
  if (!client) throw new ServiceUnavailableException("ANTHROPIC_API_KEY is not set in .env");
  return client;
}

export async function callAnthropic<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new BadGatewayException("Anthropic rejected the API key");
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new HttpException("Anthropic rate limit reached, try again shortly", HttpStatus.TOO_MANY_REQUESTS);
    }
    if (err instanceof APIError) {
      throw new BadGatewayException(`Anthropic API error ${err.status ?? ""}: ${err.message}`.trim());
    }
    if (err instanceof AnthropicError) {
      throw new InvalidOutputError(err.message);
    }
    throw err;
  }
}

export function checkStop(response: {
  stop_reason: string | null;
  stop_details?: { category?: string | null } | null;
}): void {
  if (response.stop_reason === "refusal") {
    const category = response.stop_details?.category ?? "unspecified";
    throw new HttpException(`The model declined to answer (category: ${category}).`, HttpStatus.UNPROCESSABLE_ENTITY);
  }
  if (response.stop_reason === "max_tokens") {
    throw new InvalidOutputError("response was cut off at max_tokens");
  }
}

export async function withOneRetry<T>(
  attempt: (feedback: string | null) => Promise<T>,
  onRetry: (message: string) => void,
): Promise<T> {
  try {
    return await attempt(null);
  } catch (err) {
    if (!(err instanceof InvalidOutputError)) throw err;
    onRetry(err.message);
    try {
      return await attempt(
        `Your previous response failed validation: ${err.message}\nRespond again with output that matches the required format.`,
      );
    } catch (retryErr) {
      if (retryErr instanceof InvalidOutputError) {
        throw new OutputFailedTwiceError(`Model output failed validation twice: ${retryErr.message}`);
      }
      throw retryErr;
    }
  }
}
