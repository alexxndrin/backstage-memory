import { app } from "./app.js";
const host = process.env.HOST || "127.0.0.1";
app.listen(process.env.PORT || 3000, host, () =>
  console.log("http://" + host + ":" + (process.env.PORT || 3000)),
);
