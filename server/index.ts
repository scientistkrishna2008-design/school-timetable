import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { GOOGLE_CLIENT_ID, ROOT_DIR, app } from './app.js';

const PORT = Number(process.env.PORT || 3001);

// Serve built client in standalone production mode
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`School Timetable server listening on http://localhost:${PORT}`);
  if (!GOOGLE_CLIENT_ID) {
    console.log('Note: GOOGLE_CLIENT_ID not set; Dev Preview sign-in is enabled against config/allowedAccounts.ts.');
  }
});
