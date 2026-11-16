import { db } from "./db";
import { Repo } from "./repo";

export { db };
export const repo = new Repo(db);
