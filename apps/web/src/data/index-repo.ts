import { db } from "./db";
import { Repo } from "./repo";

export const repo = new Repo(db);
