// Prints a bcrypt hash for a password, for creating a user straight in MySQL (there's no new-user page yet).
// Usage: node scripts/hash-password.js
// The password is typed without being shown, and never lands in your shell history.
// Uses the same bcrypt and cost (10 rounds) as auth.js, so the login page accepts it.
import bcrypt from "bcrypt";

const stdin = process.stdin;
stdin.setEncoding("utf8");
// Characters typed (or pasted, or piped) past the end of one answer, kept for the next.
let pending = "";

const readHidden = (prompt) =>
  new Promise((resolve) => {
    process.stdout.write(prompt);
    let value = "";

    const finish = () => {
      stdin.setRawMode?.(false);
      stdin.pause();
      stdin.off("data", onData);
      stdin.off("end", finish);
      process.stdout.write("\n");
      resolve(value);
    };

    // A chunk can hold several characters (a pasted password, or piped input), so handle them one by one.
    const take = (chunk) => {
      const chars = [...chunk];
      for (let i = 0; i < chars.length; i++) {
        const char = chars[i];
        if (char === "\r" || char === "\n" || char === "\u0004") {
          pending = chars.slice(i + 1).join("").replace(/^\n/, "");
          finish();
          return;
        }
        if (char === "\u0003") {
          process.stdout.write("\n");
          process.exit(1);
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    const onData = (chunk) => take(chunk);

    if (pending) {
      const leftover = pending;
      pending = "";
      take(leftover);
      if (/[\r\n\u0004]/.test(leftover)) return;
    }

    stdin.setRawMode?.(true);
    stdin.on("data", onData);
    stdin.on("end", finish);
    stdin.resume();
  });

const password = await readHidden("Password: ");
const again = await readHidden("Same password again: ");

if (password === "" || password !== again) {
  console.error(password === "" ? "The password can't be empty." : "The passwords don't match.");
  process.exit(1);
}

console.log(await bcrypt.hash(password, 10));
