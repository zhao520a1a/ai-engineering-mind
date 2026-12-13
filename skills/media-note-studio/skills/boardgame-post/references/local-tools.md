# 本地渲染工具：复用执行器，不冻结设计

## HTML → PNG

执行`scripts/render-card.cjs`，不在普通制卡任务加载脚本全文。它只提供已有自包含HTML的本地只读预览、截图和布局诊断，不生成游戏规则、角色或固定版式。

```json
{
  "html":"/已授权目录/教学卡.html",
  "selector":"#teachingCard",
  "outputDir":"/已授权目录/验收-v2",
  "stem":"教学卡",
  "designWidth":900,"designHeight":1200,
  "outputWidth":1800,"outputHeight":2400,
  "playwrightModule":"/实际探测的/node_modules/playwright",
  "channel":"chrome"
}
```

```text
node <SKILL_DIR>/scripts/render-card.cjs --input <CONFIG_JSON>
```

- **导出倍率必须整数且≥2（单一事实源）**：最终PNG默认1800×2400（设计900×1200、dsf=2）。非整数倍率（如1200/900=1.333）栅格出的小字灰晕更宽，HTML里看不出发虚、PNG放大即糊；渲染器已用`EXPORT_SCALE`门禁拒绝非整数或<2倍配置。1200×1600只作缩略预览：由1800×2400成品用PIL LANCZOS降采样生成，不再直接渲染，也不冒充定稿。
- 先确认输出父目录存在。`outputDir`须全新或空目录；失败报告和旧截图保留，下一次换新目录，不覆盖历史。
- `playwrightModule`由当前可用模块定位；`channel`或`executablePath`二选一。不设置固定用户路径，不自动安装浏览器或npm包。实际`require`和浏览器启动是预检，不以“文件存在”当可运行。
- HTML必须将图片/字体/CSS嵌入，不能依赖CDN、外部脚本、外部图片。脚本仅绑定127.0.0.1并阻止外部网络请求。
- `?export=1`时卡片必须是未经缩放的设计尺寸，页面margin为0；普通打开等比缩放居中。设计与导出比例不一致会被拒绝，不拉伸。
- 默认一次导出PNG＋desktop/390/320预览。初版只需核心情境与一张手机预览，可配`viewports:[{"name":"390","width":390,"height":844}]`；最终必须恢复完整预览检查。不要每次纯文案修订都跑未受影响的额外交互测试。
- 输出`status/errorCodes/screenshots/report.path`。错误、broken image、截断、溢出或文本遮挡检查失败导致非零退出；失败截图只用于排查，不交付为通过。
- **检查器不能证明视觉清晰**：必须Read最终PNG和手机截图，检查字形、拥挤和因果图。另须从最终PNG按1:1裁出最小字号区域Read检查笔画边缘（无灰晕糊边），并Read 1200缩略确认缩后仍可读；如需放大阅读，明确说，不称手机直接清晰。**裁框不目测、不临时写测量脚本**：取导出视图report的`minText.rects`（渲染器实测的最小字号文本行，导出像素空间，含element/text便于认区域），外扩约8px用PIL裁切。
- **清晰度修复重导出＝内容零变化**：预览dsf=1与导出倍率无关，仅修倍率时新旧desktop/390/320预览哈希逐字节相同即零内容变化证据；仍新建outputDir/stem保存，不覆盖旧版，交接trail记明重导出原因与证据。
- **旧成品复用门禁**：交接登记或表内已有成品PNG的尺寸须符合本约定；分数倍率旧图（如1200×1600）即使指纹与登记一致也不直接交付或入表，先按本约定重导出（内容零变化）再走验收/归档。指纹匹配不豁免清晰度约定。
- 仅用户要求了交互时，另外验证演练/重置/合法状态；此工具没有测试业务互动。

## 字体与制作源

复用当前项目已可用的字体/许可证与嵌入方式，只改文字、内容结构和配色；不每次发明新构建流程。字体若只覆盖旧文本须重新子集化或换完整已授权字体，不允许缺字回退。Google Fonts已下载合法文件可本地内嵌，不必反复联网获取。

若使用Pillow/fontTools，先实际`import PIL.Image`、`from fontTools import subset`；仅find_spec不够。本机会出现x86_64扩展与arm64不匹配，确认是该错误后可用已有`arch -x86_64 /usr/bin/python3`执行；不把这一路径写成跨平台默认，不自动装系统依赖。Node截图路线本身不依赖Python。

## 图片指纹与归档

同插件的`boardgame-research/scripts/asset-check.cjs`是唯一素材指纹实现；需要时按其`references/local-tools.md`执行fingerprint/compare，避免复制哈希实现或再次调研。运行前确认该技能目录真实存在；独立使用post缺此依赖时报告缺口，或用已验证的本地hash工具明确执行相同字节/尺寸核验，不声称调用过不存在的脚本。

## 维护测试

`node <SKILL_DIR>/scripts/test-render-card.cjs --input <TEST_CONFIG_JSON>`。配置同渲染器，outputDir为新测试目录、html为只读的既有最终HTML；会创建故障注入副本并验证负例非零退出。不编辑原稿，不联网、不写真实表格。结构／测试通过不代替人工看图。
