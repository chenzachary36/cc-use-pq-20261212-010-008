export function node(tag, content, cls) {
  let n = document.createElement(tag);
  if (content !== undefined) n.textContent = content;
  if (cls) n.className = cls;
  return n;
}
export const get = (id) => document.getElementById(id);
export function note(text) {
  get("note").textContent = text;
}
export function action(call) {
  return async (event) => {
    event?.preventDefault();
    let target = event?.currentTarget;
    if (target?.tagName === "BUTTON") target.disabled = true;
    try {
      note("");
      await call(event);
    } catch (error) {
      note(error.message);
    } finally {
      if (target) target.disabled = false;
    }
  };
}
export function button(label, call) {
  let el = node("button", label);
  el.type = "button";
  el.onclick = action(call);
  return el;
}
export function field(parent, label, value = "", big = false) {
  let wrap = node("label", label);
  let input = node(big ? "textarea" : "input");
  if (big) input.rows = 3;
  input.value = value;
  wrap.append(input);
  parent.append(wrap);
  return input;
}
export function download(name, data) {
  let url = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  const a = node("a");
  a.href = url;
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function upload(input, handler) {
  input.onchange = action(async () => {
    let file = input.files[0];
    if (!file) return;
    input.value = "";
    const content = await file.text();
    await handler(JSON.parse(content));
  });
}
export function choose(parent, caption, values) {
  let label = node("label", caption);
  let select = node("select");
  for (let [key, title] of values) select.add(new Option(title, key));
  label.append(select);
  parent.append(label);
  return select;
}
export function commit(key, previous, next) {
  if (localStorage.getItem(key) !== previous)
    throw Error("本窗口内容已过期，请重新打开");
  let text = JSON.stringify(next);
  localStorage.setItem(key, text);
  return text;
}
