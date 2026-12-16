export function check(ok, message = "请求无效", status = 400) {
  if (!ok) throw new Response(message, { status });
}
export function encode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
