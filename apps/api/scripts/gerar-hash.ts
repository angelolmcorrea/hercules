import { hashSenha } from "../src/lib/senha.ts";
const senha = process.argv[2] ?? "142536";
console.log(hashSenha(senha));
