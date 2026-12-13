# 本地素材工具（执行，不加载代码）

两个脚本都只处理本地数据，不访问网络、DWS或认证；不负责下载、规则事实核验或图片视觉判断。不安装依赖，Node内置模块即可。输入配置相对路径按当前工作目录解析，输出仅新建、绝不覆盖。

## 1. 取得指纹与原始尺寸

```json
{"operation":"fingerprint","files":[{"path":"/已授权目录/盒图.jpg","role":"box","sourcePage":"https://publisher.example/game","sourceUrl":"https://publisher.example/game.jpg?v=1"}]}
```

把上面的配置保存为本轮新JSON文件，再调用实际技能目录中的脚本：

```text
node <SKILL_DIR>/scripts/asset-check.cjs --input=<CONFIG_JSON> --output=<NEW_MANIFEST_JSON>
```

输出`files[].filename/format/width/height/bytes/sha256/sourcePage/sourceUrl`；SHA256完整64位，不另行概括或截短。PNG/JPEG/WebP有边界检查；PDF仅算二进制指纹，不代表内容有效。未知格式返回binary，不能把binary当已通过的图片。

## 2. 核对上传回下载文件

先用宿主允许的方式将表内附件下载到本地新文件。临时签名只作传输，不写进配置或报告。

```json
{"operation":"compare","original":"/已授权目录/成品.png","download":"/已授权目录/回读.png","expectedSha256":"从指纹输出原样取64位哈希","expectedSize":443267}
```

使用同一命令入口。`success=true`且`byteIdentical=true`才证明字节一致；否则退出非零并给脱敏诊断。不缩小、转码后再比，回读必须是完整原文件。

## 3. 写入前的字段格式门禁

`scripts/format-check.cjs` 校验拟写入的官方年龄／时长明细／性价比是否符合短格式口径（口径本身见 `field-mapping.md`）。批量写入前跑，不要写完再靠回读兜底。

```json
{"rows":[{"游戏":"卡波","官方年龄":"8+","时长明细":"20-45分钟","性价比":"……我给「人上人」"}]}
```

```text
node <SKILL_DIR>/scripts/format-check.cjs --input=<CONFIG_JSON> --output=<NEW_REPORT_JSON>
```

输出 `success/checked/failedCount/failures/warnings/tierDistribution`；`success=true` 且退出码 0 才可进入写入。缺某字段的行只校验已有字段，不当作失败。

拦截范围刻意收窄：金额（`八十多元`、`¥199`、`三十美元`）、币种符号、平台与店铺名、显式价格词（价格／价位／售价／原价／定价／折扣／包邮…）。**不拦**「便宜」「贵」这类定性说法，也不按单字命中「块」「元」——已入库文案里有“26块数字牌”“布块和纽扣”，放宽到会误杀。第一人称取舍句缺失只进 `warnings`，不判失败。

测试：`node --test <SKILL_DIR>/scripts/test-format-check.cjs`，含误杀回归用例。

## 限制与验证

- 公开URL允许版本参数，若含签名、token、expiry等凭据则拒绝保存；不修复被模型拼坏的地址，返回来源核对。
- 原文件与回下载比较不等于证实两个文件来自正确游戏；仍须人工Read、检查版本及来源。
- 对已有输出报错时换**新版本输出名**，不覆盖或删历史。
- 测试：`ASSET_CHECK_TEST_CONFIG=<ABSOLUTE_CONFIG_JSON> node --test <SKILL_DIR>/scripts/test-asset-check.cjs`。配置显式提供绝对路径`outputDir`（已存在）、`projectDir`、`png/jpeg/webp/webpx`及四组`pngWidth/pngHeight`、`jpegWidth/jpegHeight`、`webpWidth/webpHeight`、`webpxWidth/webpxHeight`独立期望尺寸；无固定用户路径。只写测试目录，不操作真实素材库。
