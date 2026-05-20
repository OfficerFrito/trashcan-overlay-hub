const socket = io();
const alerts = document.getElementById("alerts");

socket.on("connect", () => {
  console.log("Alerts overlay connected:", socket.id);
});

socket.on("themeChange", data => {
  document.body.className = "";
  document.body.classList.add(`theme-${data.theme || "trashcan"}`);
});

socket.on("streamAlert", data => {
  const div = document.createElement("div");

  div.classList.add("alert");
  div.classList.add(data.type);

  div.innerHTML = escapeHtml(data.text);

  alerts.appendChild(div);

  setTimeout(() => {
    div.classList.add("leaving");

    setTimeout(() => {
      div.remove();
    }, 500);
  }, 6000);
});

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}