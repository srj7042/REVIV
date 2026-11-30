#!/usr/bin/env node
import { createApp } from '../app.js';

const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 8000;
const { app } = createApp();

app.listen(port, () => {
  process.stdout.write(`[REVIV API] REST Server listening on http://localhost:${port}\n`);
  process.stdout.write(`[REVIV API] OpenAPI spec available at http://localhost:${port}/api/v1/docs/openapi.json\n`);
});
