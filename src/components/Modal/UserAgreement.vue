<!-- 用户协议 -->
<template>
  <div class="user-agreement">
    <n-h1 class="title">软件许可使用协议</n-h1>
    <n-scrollbar class="scrollbar">
      <n-flex class="date" justify="center">
        <n-tag round>生效日期：2026 年 12 月 12 日</n-tag>
        <n-tag type="warning" round>更新日期：2026 年 12 月 12 日</n-tag>
        <n-tag type="info" round>协议版本：v2.1</n-tag>
      </n-flex>
      <n-alert type="warning" title="重要声明">
        随身听是一款完全免费且开源的 Android 音乐播放器修改版，基于 SPlayer 修改，遵循 AGPL-3.0 开源协议发布。
        本软件永远不会向用户收取任何费用。如果您是从第三方渠道付费购买本软件，
        您可能遇到了诈骗，请立即停止使用并举报。
      </n-alert>
      <n-p>
        欢迎使用随身听（以下简称"本软件"）。本软件是一个本地音乐播放软件，可能会调用第三方 API
        来增强其功能。请在使用本软件前仔细阅读本用户协议。本协议是您（以下简称"用户"）与随身听
        维护者（以下简称"开发者"）之间的法律协议。一旦您下载、安装或使用本软件，即表示您同意接受本协议的所有条款和条件。
      </n-p>
      <n-h3 prefix="bar"> 软件使用 </n-h3>
      <n-ol>
        <n-li>本软件是一款本地音乐播放软件，允许用户播放存储在设备上的音频文件。</n-li>
        <n-li>开发者保留随时修改、更新或终止软件及其功能的权利，而无需提前通知用户。</n-li>
        <n-li>用户必须年满 18 岁或在父母或监护人的监督下使用本软件。</n-li>
      </n-ol>
      <n-h3 prefix="bar"> 开源许可 </n-h3>
      <n-ol>
        <n-li>本软件是基于 AGPL-3.0 许可发布的开源软件。</n-li>
        <n-li>用户在使用、修改和分发本软件时，必须遵守 AGPL-3.0 许可的条款和条件。</n-li>
        <n-li>本软件基于 SPlayer（https://github.com/imsyy/SPlayer）与 SPlayer for Android 修改而来，原项目版权归原作者及贡献者所有；本修改版为非官方发布，不代表原作者，也不得暗示获得原作者官方认可。</n-li>
        <n-li>
          AGPL-3.0 许可的详细信息可以在以下链接找到：
          <n-a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank">
            GNU Affero General Public License v3.0
          </n-a>
        </n-li>
      </n-ol>
      <n-h3 prefix="bar"> 第三方 </n-h3>
      <n-ol>
        <n-li>本软件可能会调用第三方 API 以提供额外功能（例如，歌词显示、专辑封面获取等）。</n-li>
        <n-li>
          开发者不对第三方 API 的准确性、完整性或合法性负责。用户使用第三方 API
          时，应遵守第三方提供商的服务条款和隐私政策。
        </n-li>
        <n-li>由于第三方 API 引起的任何问题或纠纷，开发者不承担任何责任。</n-li>
        <n-li>本软件与网易云音乐、QQ 音乐、酷狗音乐等第三方平台无隶属或官方授权关系，相关商标、服务与内容归各自权利人所有。</n-li>
      </n-ol>
      <n-h3 prefix="bar"> 用户责任 </n-h3>
      <n-ol>
        <n-li>
          用户应遵守所有适用的法律法规，确保通过合法手段获取音乐文件，并在使用本软件时不侵犯任何第三方的版权或其他合法权益。
        </n-li>
        <n-li>
          用户不得使用本软件进行任何非法活动，包括但不限于侵犯版权、传播恶意软件、非法获取数据等。
        </n-li>
      </n-ol>
      <n-h3 prefix="bar"> 知识产权 </n-h3>
      <n-ol>
        <n-li>
          除依据 AGPL-3.0 授权的开源部分、上游 SPlayer / SPlayer for Android 项目及其贡献者内容、以及第三方内容外，本修改版新增的名称、图标、界面设计等归其各自权利人所有。
        </n-li>
        <n-li>
          AGPL-3.0 已授权的复制、修改、分发等权利不受本条限制；对开源部分的使用、修改与分发请遵循 AGPL-3.0。
        </n-li>
        <n-li>本软件不提供、不托管任何音乐内容；歌曲、封面、歌词等均来自用户设备或第三方接口，用户应自行确保其访问和使用的合法性。</n-li>
      </n-ol>
      <n-h3 prefix="bar"> 免责声明 </n-h3>
      <n-ol>
        <n-li>
          本软件按“现状”提供，不提供任何形式的明示或暗示保证，包括但不限于适销性、特定用途适用性和非侵权性。
        </n-li>
        <n-li>
          开发者不保证本软件的功能不会中断或无错误，也不保证本软件适用于用户的特定需求。
        </n-li>
        <n-li> 用户使用本软件过程中产生的任何直接或间接损失，开发者不承担任何责任。 </n-li>
      </n-ol>
      <n-h3 prefix="bar"> 责任限制 </n-h3>
      <n-ol>
        <n-li>
          在适用法律允许的最大范围内，开发者对因使用或无法使用本软件而导致的任何间接、偶然、特殊、继发或惩罚性损害不承担责任，即使开发者已被告知此类损害的可能性。
        </n-li>
        <n-li>
          在任何情况下，开发者对用户的全部责任，不论是合同、侵权（包括过失）或其他方面的责任，总额不超过用户为使用本软件所支付的费用（如果有）。
        </n-li>
      </n-ol>
      <n-h3 prefix="bar"> 终止 </n-h3>
      <n-ol>
        <n-li> 开发者有权在不提前通知的情况下，因任何原因或无原因终止本协议。 </n-li>
        <n-li> 本协议终止后，用户应停止使用本软件并删除其所有副本。 </n-li>
      </n-ol>
      <n-h3 prefix="bar"> 隐私政策 </n-h3>
      <n-ol>
        <n-li> 本软件可能会在本地保存账号登录凭证、播放记录和偏好设置，用于提供登录与播放功能。 </n-li>
        <n-li>
          网易云 / QQ 音乐 / 酷狗等平台的登录凭证仅保存在本机应用私有目录，用于与对应平台通信；除实现登录与播放所必需外，不会上传到本修改版维护者的服务器，也不会出售给第三方。
        </n-li>
        <n-li>用户可在退出登录或清除应用数据时删除本地凭证；使用第三方平台账号即表示用户同意同时受该平台的服务条款约束。</n-li>
      </n-ol>
      <n-h3 prefix="bar"> 更新与变更 </n-h3>
      <n-ol>
        <n-li> 开发者保留随时更新和修改本协议的权利。 </n-li>
        <n-li>
          更新后的协议将通过适当的方式通知用户，包括但不限于在本软件中发布或通过电子邮件发送通知。
        </n-li>
      </n-ol>
      <n-h3 prefix="bar"> 其他 </n-h3>
      <n-ol>
        <n-li> 本协议受中华人民共和国法律管辖，不考虑其法律冲突条款。</n-li>
        <n-li>
          如果本协议的任何条款被视为无效或不可执行，该条款将被修改以反映双方的意图，其余条款仍然完全有效。
        </n-li>
        <n-li>
          本协议的所有标题仅仅是为了醒目及阅读方便，本身并没有实际涵义，不能作为解释本协议涵义的依据。
        </n-li>
        <n-li>
          本协议构成您与开发者之间关于使用本软件的完整协议，并取代之前的所有口头或书面协议和陈述。
        </n-li>
      </n-ol>
      <n-card ref="readOverRef">
        若你（使用者）接受以上协议，请点击下面的“同意并使用”按钮签署本协议，若不接受，请点击“不同意”后软件将退出并清除本软件的所有数据。
      </n-card>
    </n-scrollbar>
    <n-flex justify="center">
      <n-button v-if="isElectron" type="error" @click="closeApp">不同意</n-button>
      <n-button type="success" @click="agreeToAgreement" :disabled="!isReadOver">
        {{ isReadOver ? "同意并使用" : "请先完整阅读" }}
      </n-button>
    </n-flex>
  </div>
</template>

<script setup lang="ts">
import { isElectron } from "@/utils/env";
import { useSettingStore } from "@/stores";
import { CURRENT_AGREEMENT_VERSION } from "@/constants/agreement";

const emit = defineEmits<{
  close: [];
}>();

const settingStore = useSettingStore();
const readOverRef = ref<HTMLElement | null>(null);

// 是否阅读完毕
const isReadOver = useElementVisibility(readOverRef);

// 同意协议
const agreeToAgreement = () => {
  if (!isReadOver.value) return;
  // 更新协议版本
  settingStore.userAgreementVersion = CURRENT_AGREEMENT_VERSION;
  // 关闭弹窗
  emit("close");
};

// 关闭软件
const closeApp = () => {
  window.electron.ipcRenderer.send("quit-app");
};
</script>

<style lang="scss" scoped>
.user-agreement {
  :deep(.scrollbar) {
    max-height: 60vh;
    margin-bottom: 20px;
    .n-scrollbar-content {
      overflow: hidden;
      padding-right: 12px;
    }
  }
  .n-alert {
    margin: 20px 0;
  }
  .title {
    text-align: center;
  }
  .n-p {
    font-size: 16px;
    text-indent: 2em;
  }
  .n-ol {
    font-size: 16px;
  }
  .n-card {
    --n-font-size: 18px;
    --n-border-radius: 12px;
    margin-top: 20px;
    margin-bottom: 20px;
  }
}
</style>
