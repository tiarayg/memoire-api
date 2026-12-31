import * as dotenv from "dotenv";
dotenv.config();

import app from "./src/app.js";
import {
  closeAnonymousWallPubSub,
  initAnonymousWallPubSub,
} from "./src/modules/anonymous-capsule/realtime.js";

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  void initAnonymousWallPubSub();
});

const shutdown = () => {
  void closeAnonymousWallPubSub().finally(() => {
    server.close(() => process.exit(0));
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
