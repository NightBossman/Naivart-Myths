// Skrypt kopiuje do katalogu wynikowego wyłącznie gotowy program.
import { copyFile } from "node:fs/promises";
await copyFile("src-tauri/target/release/naivart-myths.exe", "Naivart-Myths.exe");
