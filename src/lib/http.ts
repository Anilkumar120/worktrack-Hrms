import { NextResponse } from "next/server";
export function errorResponse(error: unknown, fallback = "Something went wrong") {
  const message = error instanceof Error ? error.message : fallback;
  return NextResponse.json({ error: message }, { status: 400 });
}
export function unauthorized() { return NextResponse.json({ error: "Please log in to continue." }, { status: 401 }); }
export function forbidden() { return NextResponse.json({ error: "You do not have permission to perform this action." }, { status: 403 }); }
