import { Router } from "express";
import { openApiDocument } from "../docs/openapi.js";

export const docsRouter = Router();

docsRouter.get("/openapi.json", (_request, response) => {
  response.setHeader("Cache-Control", "public, max-age=300");
  response.status(200).json(openApiDocument);
});
