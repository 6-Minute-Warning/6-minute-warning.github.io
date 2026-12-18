/* The tester's only way into HQ: node hqb.mjs <port> <tester> <look|click|fill|select|tick|type|key|scroll|back|done> [what] [value] */
const [port, id, cmd, a, b] = process.argv.slice(2);
if (!cmd) {
  console.log('look | click "words on it" [which match] | fill "label" "text" | select "label" "option" | tick "label" | type "text" | key Enter | scroll down|up | back | done PASS|FAIL "why"');
  process.exit(0);
}
const res = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: JSON.stringify({ id, cmd, a, b }) });
const out = await res.json();
if (out.window !== undefined) console.log(`Picture of the window: ${out.screenshot}\nActions left: ${out.actionsLeft}\n--- what the window shows ---\n${out.window}`);
else console.log(JSON.stringify(out));
