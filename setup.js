import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const password = randomBytes(20).toString("hex");
writeFileSync(
  ".env",
  "POSTGRES_PASSWORD=" +
    password +
    "\nDATABASE_URL=postgres://postgres:" +
    password +
    "@localhost:5432/backstage\nJWT_SECRET=" +
    randomBytes(48).toString("hex") +
    "\nPORT=3000\n",
  { flag: "wx", mode: 0o600 },
);
console.log("Создан .env. Для локальной БД измените DATABASE_URL.");
