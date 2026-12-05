# 安卓正式版：签名密钥和发布

正式版 APK 用你自己的密钥签名。安卓只允许「同一把密钥 + 更大的版本号」覆盖升级，所以：

- 密钥只建一次，以后每个版本都用它。**丢了就再也无法覆盖升级**，请备份到两个地方（比如网盘 + U 盘）。
- 密钥和密码只放进 GitHub Secrets，不要提交到仓库，也不要发到聊天里。

## 一、创建密钥（只做一次）

需要电脑上有 Java（装过 Android Studio 就有；没有的话装 [Temurin JDK](https://adoptium.net/)）。

在终端运行（Windows 用 PowerShell，命令一样）：

```
keytool -genkeypair -v -keystore my-ielts-release.jks -alias my-ielts -keyalg RSA -keysize 2048 -validity 10000
```

它会让你设一个密码（输两次），再问姓名、单位等，随便填或直接回车，最后输入 `y` 确认。
如果它再让你给 key 设密码，直接回车表示和上面一样。

得到文件 `my-ielts-release.jks`，先把它备份好。

## 二、把密钥转成文本

macOS / Linux：

```
base64 -i my-ielts-release.jks | tr -d '\n' > keystore.txt
```

Windows PowerShell：

```
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\my-ielts-release.jks")) | Out-File -Encoding ascii keystore.txt
```

## 三、在 GitHub 添加 4 个 Secrets

打开仓库 Settings → Secrets and variables → Actions → New repository secret，逐个添加：

| 名字 | 值 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `keystore.txt` 的全部内容 |
| `ANDROID_KEYSTORE_PASSWORD` | 第一步设的密码 |
| `ANDROID_KEY_ALIAS` | `my-ielts` |
| `ANDROID_KEY_PASSWORD` | 同上面的密码（第一步单独设过 key 密码才填那个） |

添加完删掉 `keystore.txt`（`.jks` 文件保留备份）。

## 四、发布一个版本

Actions → Build APK → Run workflow，填版本号（比如 `1.1.0`）→ Run。
大约 5 分钟后，仓库 Releases 里会出现 `v1.1.0`，附带 `my-ielts-1.1.0.apk`。

- 版本号格式 `x.y.z`，每次都要比上一次大，否则手机拒绝升级。
- 也可以直接推送标签 `v1.1.0` 触发同样的流程。
- 勾选「只试构建」只生成 APK（在运行页面的 Artifacts 里），不发 Release。

## 从旧的测试版换过来

以前 Actions 里下载的 APK 是测试签名，和正式密钥不同，**不能直接覆盖**。第一次装正式版前要先卸载旧版。
卸载会清掉手机里的本地学习记录；已登录同步账号的话，装好新版重新登录即可恢复。
之后的正式版都能直接覆盖升级。
