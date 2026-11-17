const fs = require("fs");
const path = require("path");

const pluginName = "smart-notes";

const root = path.resolve(__dirname, "..");
const vaultRoots = [
    path.join("C:", "vault", "obsidian-vault-main"),
    path.join("C:", "Users", "Usuario", "Documents", "Obsidian Vault"),
];

// Descobre todas as configurações do Obsidian no vault, incluindo as pastas
// específicas de cada dispositivo (.obsidian-desktop, .obsidian-desktop-avell,
// .obsidian-desktop-samsung etc.). Assim, novos dispositivos não exigem
// alterações manuais neste script.
const configDirectories = vaultRoots
    .filter((vaultRoot) => fs.existsSync(vaultRoot))
    .flatMap((vaultRoot) =>
        fs
            .readdirSync(vaultRoot, { withFileTypes: true })
            .filter(
                (entry) =>
                    entry.isDirectory() && entry.name.startsWith(".obsidian")
            )
            .map((entry) => path.join(vaultRoot, entry.name))
    );

const targets = configDirectories.map((configDirectory) =>
    path.join(configDirectory, "plugins", pluginName)
);

const files = [
    "main.js",
    "manifest.json",
    "styles.css"
];

if (targets.length === 0) {
    console.log("Nenhuma pasta .obsidian encontrada nos vaults configurados.");
    process.exit(0);
}

for (const target of targets) {
    if (!fs.existsSync(target)) {
        fs.mkdirSync(target, { recursive: true });
    }

    const configName = path.basename(path.dirname(path.dirname(target)));

    for (const file of files) {
        const src = path.join(root, file);

        if (fs.existsSync(src)) {
            fs.copyFileSync(src, path.join(target, file));
            console.log(`✓ ${file} -> ${configName}/plugins/${pluginName}`);
        }
    }
}

console.log(`Plugin copiado para ${targets.length} configuração(ões) do Obsidian.`);
