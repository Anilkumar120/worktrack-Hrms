export async function sendEmailNotice(to: string | undefined, subject: string, text: string): Promise<boolean> {
  const endpoint = process.env.EMAIL_GATEWAY_URL;
  if (!endpoint || !to) return false;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(process.env.EMAIL_GATEWAY_TOKEN ? { Authorization: `Bearer ${process.env.EMAIL_GATEWAY_TOKEN}` } : {}) },
    body: JSON.stringify({ to, subject, text }),
  });
  if (!response.ok) throw new Error(`Email notification gateway returned ${response.status}`);
  return true;
}
