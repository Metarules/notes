// Тема и фон (котики или нет) до отрисовки страницы (подключается в <head>): выбор с этого устройства, иначе — как в системе.
// Отдельным файлом, потому что встроенные скрипты защита страницы (CSP) запрещает.
(function () {
  var t = null;
  try { t = localStorage.getItem("theme"); } catch (e) {}
  if (t !== "dark" && t !== "light") t = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", t);
  var p = null; // фон с котиками («Фон» в «Настройках») — тоже до отрисовки, чтобы не мелькал
  try { p = localStorage.getItem("pattern"); } catch (e) {}
  document.documentElement.setAttribute("data-cats", p === "off" ? "off" : "on");
  // компьютер (только мышь/тачпад, без сенсорного экрана): своей клавиатуры суммы нет — сумму набирают на обычной
  // (keypad.js это уже умеет), и «Виброотклика» нет — там нечему вибрировать. Телефоны, планшеты (и iPad с клавиатурой)
  // и ноутбуки с сенсорным экраном остаются как есть.
  var desk = false;
  try { desk = !!window.matchMedia && !window.matchMedia("(any-pointer: coarse)").matches && !(navigator.maxTouchPoints > 0); } catch (e) {}
  if (desk) document.documentElement.classList.add("desk");
})();
