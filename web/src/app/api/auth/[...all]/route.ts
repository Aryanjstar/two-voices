import { auth, withClientAddress } from "@/server/auth";
import { toNextJsHandler } from "better-auth/next-js";

const handler = toNextJsHandler(auth);

export async function GET(request: Request) {
  return handler.GET(withClientAddress(request));
}

export async function POST(request: Request) {
  return handler.POST(withClientAddress(request));
}
