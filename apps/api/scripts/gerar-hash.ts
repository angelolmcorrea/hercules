import { hashSenha } from "../src/lib/senha.js";
const senha = process.argv[2] ?? "142536";
console.log(await hashSenha(senha));
