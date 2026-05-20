const socket = io();
const chat = document.getElementById("chat");

socket.on("connect", () => {
  console.log("Chat overlay connected:", socket.id);
});

socket.on("themeChange", data => {
  document.body.className = "";
  document.body.classList.add(`theme-${data.theme || "trashcan"}`);
});

socket.on("chatMessage", data => {
  const div = document.createElement("div");

  div.classList.add("message");
  div.classList.add(data.platform);

  const badge =
    data.platform === "tiktok"
      ? "TT"
      : data.platform === "bot"
        ? "BOT"
        : "TWITCH";

  div.innerHTML = `
    <div class="topline">
      <span class="badge ${data.platform}">${badge}</span>
      <span class="username">${escapeHtml(data.username)}</span>
    </div>

    <div class="chat-text">
      ${escapeHtml(data.message)}
    </div>
  `;

  chat.appendChild(div);

  while (chat.children.length > 8) {
    chat.removeChild(chat.firstChild);
  }

  setTimeout(() => {
    div.classList.add("leaving");

    setTimeout(() => {
      div.remove();
    }, 400);
  }, 15000);
});

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}