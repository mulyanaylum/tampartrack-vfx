export default {
  async fetch() {
    return new Response(JSON.stringify({
      error: "R2 upload and delete routes are disabled until authentication is configured."
    }), {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json"
      }
    });
  }
};
