export function withDeadline(promise, label, ms, interruption) {
  let timer;
  return Promise.race([promise, ...(interruption ? [interruption] : []),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out.`)), ms);
    })]).finally(() => clearTimeout(timer));
}
