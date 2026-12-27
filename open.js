const form = document.getElementById("access");
const field = document.getElementById("password");
const toggle = document.getElementById("reveal");
const message = document.getElementById("message");
const button = document.getElementById("open");
const label = button.querySelector("span");
const decode = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function showPassword(show) {
  field.type = show ? "text" : "password";
  toggle.setAttribute("aria-label", show ? "Skrýt heslo" : "Zobrazit heslo");
  toggle.setAttribute("aria-pressed", String(show));
}
toggle.addEventListener("click", () => {
  showPassword(field.type === "password");
  field.focus();
});
field.addEventListener("input", () => {
  field.removeAttribute("aria-invalid");
  message.textContent = "";
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

async function unlock(password) {
  const { salt, iterations, manifest } = form.dataset;
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: decode(salt),
      iterations: Number(iterations),
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const decrypt = (bytes, purpose) =>
    crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes.subarray(0, 12),
        additionalData: encoder.encode(purpose),
      },
      key,
      bytes.subarray(12),
    );
  const index = JSON.parse(
    decoder.decode(await decrypt(decode(manifest), "index-v1")),
  );
  field.value = "";
  label.textContent = "Načítám atlas…";
  const response = await fetch("./" + index.filename, { credentials: "omit" });
  if (!response.ok) throw Error("Missing file");
  const encrypted = new Uint8Array(await response.arrayBuffer());
  if (encrypted.length !== index.length) throw Error("Incomplete file");
  const bytes = new Uint8Array(await decrypt(encrypted, "atlas-v1"));
  const app = JSON.parse(decoder.decode(bytes.subarray(0, index.header)));
  const files = { trips: app.trips, borders: app.borders };
  let offset = index.header;
  for (const [path, size] of index.pictures) {
    files[path] = bytes.subarray(offset, offset + size);
    offset += size;
  }
  window.atlasFiles = files;
  document.getElementById("gate-style").textContent = app.css;
  document.body.innerHTML = app.body;
  const url = URL.createObjectURL(
    new Blob([app.js], { type: "text/javascript" }),
  );
  try {
    await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (button.disabled || !field.value) return;
  if (!window.crypto?.subtle) {
    message.textContent = "Otevřete odkaz v aktuálním prohlížeči přes HTTPS.";
    return;
  }
  showPassword(false);
  message.textContent = "";
  button.disabled = field.disabled = toggle.disabled = true;
  label.textContent = "Ověřuji heslo…";
  try {
    await unlock(field.value);
  } catch (error) {
    if (!form.isConnected) {
      document.body.textContent =
        "Atlas se nepodařilo otevřít. Obnovte prosím stránku.";
      return;
    }
    const invalid = field.value !== "" && error.name === "OperationError";
    message.textContent = invalid
      ? "Nesprávné heslo. Zkuste to znovu."
      : "Atlas se nepodařilo načíst. Zkuste to znovu.";
    if (invalid) field.setAttribute("aria-invalid", "true");
    field.value = "";
    button.disabled = field.disabled = toggle.disabled = false;
    label.textContent = "Otevřít atlas";
    field.focus();
  }
});
