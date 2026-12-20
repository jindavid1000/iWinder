# shellcheck shell=sh
# lceda.sh — LCEDA-Pro（嘉立创 EDA 专业版 4.1.128）CLI 封装（移植自 esp32-shield/client）：带硬超时、会话管理、invoke 结果落盘。
# 用法：在脚本里 `. client/lceda.sh`，然后调用下面的函数。
#
# 事实（2026-12-20 实测）：
#  - CLI 起不来的根因多半是 $TMPDIR/JLCEDAPro7f931978.sock 残留（上次 owner 没退干净），
#    新 owner 的 net.listen() 报 EADDRINUSE → 15s 后 SPAWN_OWNER_TIMEOUT。先删残留 socket。
#  - 每个 invoke 都在"命令空间"里跑：先 dmt_EditorControl.openDocument(<uuid>) 再调文档 API，
#    否则 pcb_* / sch_* 返回 null（报 "Cannot read properties of null"）。
#  - 导出类 API 返回 File/Blob：脚本里 await arrayBuffer() 转 base64 返回，本地解码落盘。

LC_CLI="${LCEDA_PRO_CLI:-/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro}"
LC_ENDPOINT="JLCEDAPro7f931978"
LC_PROJ="$(cd "$(dirname "$0")/.." && pwd)/proj/power-shield-dcp3512.eprj3"
LC_OUT="${LC_OUT:-$(cd "$(dirname "$0")/.." && pwd)/client-out}"
mkdir -p "$LC_OUT"

# 过滤 Chromium 的 mach port 噪音行
lc_filter() { grep -v -e 'rendezvous' -e 'No rendezvous client' || true; }

# lc_run <timeout_s> <args...>：跑 CLI，超时杀掉；stdout 原样返回
lc_run() {
  _t="$1"; shift
  "$LC_CLI" "$@" > "$LC_OUT/.cmd.log" 2>&1 &
  _pid=$!
  _n=0
  while kill -0 "$_pid" 2>/dev/null && [ "$_n" -lt "$_t" ]; do sleep 1; _n=$((_n + 1)); done
  if kill -0 "$_pid" 2>/dev/null; then kill "$_pid" 2>/dev/null; echo "TIMEOUT after ${_t}s: $*" >&2; return 124; fi
  lc_filter < "$LC_OUT/.cmd.log"
}

# lc_json <timeout_s> <args...>：同 lc_run，只保留最后一行 JSON
lc_json() { lc_run "$@" | grep -E '^\{' | tail -n 1; }

# 残留 socket：文件在但没人监听（ECONNREFUSED）就删掉
lc_clean_stale_socket() {
  _sock="${TMPDIR:-/tmp}/${LC_ENDPOINT}.sock"
  [ -S "$_sock" ] || return 0
  if node -e 'const net=require("net");const s=net.connect(process.argv[1]);s.on("connect",()=>process.exit(3));s.on("error",()=>process.exit(0));' "$_sock"; then
    rm -f "$_sock"; echo "lceda: removed stale socket $_sock"
  fi
}

# 工程里原理图 / 图页 / PCB 的 uuid（build.js 每次重建都会换）
lc_uuids() {
  node -e '
const fs=require("fs"); const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const p=d.profile;
const sch=Object.entries(p.schematics)[0]; const sheet=Object.entries(p.sheets)[0]; const pcb=Object.entries(p.pcbs)[0];
console.log(JSON.stringify({ sch: sch[0], schName: sch[1].name, page: sheet[0], pageName: sheet[1].title, pcb: pcb[0], pcbName: pcb[1].title }));' "$LC_PROJ"
}

# 已有的本工程会话 id（没有则空）
lc_session_of_project() {
  lc_json 30 session list | node -e '
let raw=""; process.stdin.on("data",d=>raw+=d).on("end",()=>{ try { const o=JSON.parse(raw); const s=(o.value||[]).find(x=>x.path===process.argv[1]&&x.status==="alive"); console.log(s?s.sessionId:""); } catch { console.log(""); } });' "$LC_PROJ"
}

# lc_open [visible|headless]：打开工程（已有会话直接复用），输出 session id
lc_open() {
  _mode="${1:-headless}"
  _sid="$(lc_session_of_project)"
  if [ -n "$_sid" ]; then echo "$_sid"; return 0; fi
  lc_clean_stale_socket
  if [ "$_mode" = "visible" ]; then _h="false"; else _h="true"; fi
  "$LC_CLI" open --path "$LC_PROJ" --headless "$_h" > "$LC_OUT/.open.log" 2>&1 &
  _pid=$!
  _n=0
  while kill -0 "$_pid" 2>/dev/null && [ "$_n" -lt 150 ]; do
    sleep 2; _n=$((_n + 2))
    _sid="$(lc_session_of_project)"
    [ -n "$_sid" ] && break
  done
  kill "$_pid" 2>/dev/null
  if [ -z "$_sid" ]; then lc_filter < "$LC_OUT/.open.log" >&2; echo "lceda: open failed" >&2; return 1; fi
  echo "$_sid"
}

# lc_invoke <session> <timeout_ms> <code-file> [args-json] [out-name]
# 结果 JSON 写到 $LC_OUT/<out-name>.json（默认 = code-file 的文件名），并打印 ok/错误
lc_invoke() {
  _sid="$1"; _ms="$2"; _file="$3"; _args="${4:-}"; _name="${5:-$(basename "$_file" .js)}"
  if [ -n "$_args" ]; then
    lc_json $((_ms / 1000 + 30)) invoke --session "$_sid" --timeout "$_ms" --code-file "$_file" --args "$_args" > "$LC_OUT/$_name.json"
  else
    lc_json $((_ms / 1000 + 30)) invoke --session "$_sid" --timeout "$_ms" --code-file "$_file" > "$LC_OUT/$_name.json"
  fi
  node -e '
const fs=require("fs"); let raw=""; try { raw=fs.readFileSync(process.argv[1],"utf8").trim(); } catch {}
if (!raw) { console.log(process.argv[2]+": NO OUTPUT"); process.exit(1); }
let o; try { o=JSON.parse(raw.split("\n").pop()); } catch { console.log(process.argv[2]+": NON-JSON: "+raw.slice(0,200)); process.exit(1); }
if (o.ok) console.log(process.argv[2]+": ok ("+o.durationMs+" ms)"); else { console.log(process.argv[2]+": "+(o.error&&o.error.code)+" "+(o.error&&o.error.message)); process.exit(1); }' "$LC_OUT/$_name.json" "$_name"
}

lc_close() {
  _sid="$1"
  [ -n "$_sid" ] && lc_json 30 session close --session "$_sid" >/dev/null 2>&1 || true
}
