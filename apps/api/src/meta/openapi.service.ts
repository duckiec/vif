import { Injectable } from "@nestjs/common";

export type OpenApiDocument = Record<string, unknown>;

@Injectable()
export class OpenApiService {
  private document: OpenApiDocument | null = null;

  setDocument(document: OpenApiDocument): void {
    this.document = document;
  }

  getDocument(): OpenApiDocument {
    if (!this.document) {
      throw new Error("OpenAPI document has not been initialized.");
    }
    return this.document;
  }
}
