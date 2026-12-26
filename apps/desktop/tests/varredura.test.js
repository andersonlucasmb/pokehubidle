// O que a varredura de segurança de 26/12 corrigiu não pode voltar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { conferirModulo, motivoParaRecusar, TAMANHO_MAX } from '../src/hunt/modulo-confiavel.js';
import { limparTexto } from '../src/relatorio-erro.js';
import { segura } from '../app/voto-janela.js';

const ler = (arq) => readFileSync(new URL(`../${arq}`, import.meta.url), 'utf8');

test('a sessão do jogo nunca vai para uma partição gravada no disco', () => {
  const jogo = ler('app/jogo.js');
  assert.doesNotMatch(jogo, /partition:\s*['"`]persist:/);
  assert.match(jogo, /particaoDoJogo = \(nick\) => `jogo-/);
  assert.match(jogo, /PREFIXO = 'cfg-'/, 'só as opções da tela voltam');
});

test('o pacote cifra os cookies das lives e não roda como Node', () => {
  const f = JSON.parse(ler('package.json')).build.electronFuses;
  assert.deepEqual([f.enableCookieEncryption, f.runAsNode, f.onlyLoadAppFromAsar, f.enableNodeOptionsEnvironmentVariable], [true, false, true, false]);
});

test('toda página aberta pelo hub é isolada', () => {
  const partes = readdirSync(new URL('../app/', import.meta.url)).filter((n) => n.endsWith('.js') && !n.startsWith('teste-')).map((n) => ler(`app/${n}`)).join('\n');
  const blocos = [...partes.matchAll(/webPreferences:\s*\{([\s\S]*?)\}/g)].map((m) => m[1]);
  assert.ok(blocos.length >= 8);
  for (const b of blocos) { assert.match(b, /sandbox: true/); assert.match(b, /contextIsolation: true/); assert.doesNotMatch(b, /nodeIntegration: true|webSecurity: false/); }
});

test('contas de nome parecido não dividem a mesma sessão', () => {
  assert.notEqual(segura('Ana.B'), segura('AnaB'));
  assert.equal(segura('AnaB'), 'AnaB');
});

const PASTA_WIN = ['C:', 'Users', 'Maria Souza'].join('\\'); // montado aqui: nada com cara de caminho de alguém no repositório
const PASTA_LINUX = `/${['home', 'ana maria'].join('/')}`;
test('o relatório de erro tira o nome inteiro do usuário, o proxy e os nicks', () => {
  const s = limparTexto(`erro em ${PASTA_WIN}\\AppData\\x.js e ${PASTA_LINUX}/y; as conexões do jogo passam por um proxy (10.0.0.8:3128); Adicionar conta: Quinta recusada`, ['Quinta']);
  assert.doesNotMatch(limparTexto(`pasta ${PASTA_WIN}`), /Maria|Souza/);
  assert.doesNotMatch(s, /Maria|Souza|ana maria|10\.0\.0\.8|Quinta/);
});

test('a conferência dos módulos é rápida, tem limite e continua recusando', () => {
  const t0 = Date.now();
  assert.equal(motivoParaRecusar('\n'.repeat(300_000)), null);
  assert.equal(motivoParaRecusar('/* x\n'.repeat(100_000)), null);
  assert.equal(motivoParaRecusar(`import${' '.repeat(400_000)}x`), null);
  assert.ok(Date.now() - t0 < 2000);
  for (const fim of ['\r', '\u2028', '\r\n']) assert.match(motivoParaRecusar(`// x${fim}import 'node:fs'`) ?? '', /importa/);
  assert.match(motivoParaRecusar('a'.repeat(TAMANHO_MAX + 1)), /grande/);
  assert.match(motivoParaRecusar('/* oi */ import x from "node:fs"'), /importa/);
  assert.match(motivoParaRecusar('/*\n texto\n*/ process.exit()'), /usa/);
  assert.equal(motivoParaRecusar('// fala de child_process\nexport const a = 1;'), null);
  assert.throws(() => conferirModulo('import "fs"', 'x.mjs'), /recusado/);
});

test('o diagnóstico pela pasta não funciona no hub instalado', () => {
  assert.match(ler('app/principal.js'), /if \(COM_DIAGNOSTICO\) iniciarDiagnostico\(\);/);
  assert.match(ler('app/principal.js'), /COM_DIAGNOSTICO = !app\.isPackaged \|\|/);
});
