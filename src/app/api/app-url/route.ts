import { getAppUrlInfo } from "@/lib/app-url";
import { getCurrentUser } from "@/lib/session";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }

  const info = await getAppUrlInfo(request.headers);
  return new Response(JSON.stringify(info), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Vary: "Host, X-Forwarded-Host, X-Forwarded-Proto",
    },
  });
}
