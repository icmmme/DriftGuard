# ADR 0002: 阶段 1-B 采用 Windows DPAPI 主密钥并延后 SQLCipher 编译

- 状态：已采纳
- 日期：2026-11-28

## 背景

设计文档要求阶段 1 补强本地数据安全（Windows DPAPI 保护主密钥 + SQLCipher 加密数据库）。当前 Windows 开发机器已配备 MSVC 工具链，但尚未安装 `perl` 与 `nasm`（`libsqlite3-sys` 启用 `bundled-sqlcipher` 时，内部依赖 `openssl-sys` 源码编译，在 Windows 上需要 Perl 与 NASM）。

## 决策

1. **阶段 1-B 优先落地 DPAPI 主密钥基础设施**：在 `dg-win::dpapi` 中实现 `CryptProtectData` / `CryptUnprotectData` 与 `BCryptGenRandom` 32 字节主密钥生成与重载，确保密钥受当前 Windows 用户凭证保护。
2. **延后 `bundled-sqlcipher` 全库加密切换**：在阶段 1-B 不强行开启需要 Perl/NASM 的静态 OpenSSL 编译链路，保持阶段 1 主线编译门禁零外部脚本依赖；后续在打包发布前将 SQLCipher 作为独立 Cargo feature 接入并复用已生成的 DPAPI 主密钥。
