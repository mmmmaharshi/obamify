import { startApp } from "./app/app.ts";

startApp().catch((err) => {
  console.error(err);
  const loading = document.getElementById("loading_text");
  if (loading) {
    loading.innerHTML = `<div>Please enable WebGL2 / hardware acceleration in your browser :)</div><div class="error">Error: ${String(err)}</div>`;
  }
});
