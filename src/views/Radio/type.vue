<template>
  <div class="radio-type">
    <div class="type-title">
      <n-button class="back" secondary strong round @click="router.push('/radio-hot')">
        <template #icon>
          <SvgIcon name="NavigateBefore" />
        </template>
        返回全部
      </n-button>
      <n-h1 class="title">{{ radioName }}</n-h1>
    </div>
    <!-- 分类 -->
    <n-tabs class="tabs" type="segment" animated>
      <!-- 类别热门 -->
      <n-tab-pane name="type-hot" tab="热门">
        <CoverList
          :data="radioHotData"
          :loading="true"
          type="radio"
          :hiddenCover="settingStore.hiddenCovers.radio"
        />
      </n-tab-pane>
      <n-tab-pane name="type-rec" tab="推荐">
        <CoverList
          :data="radioRecData"
          :loading="true"
          type="radio"
          :hiddenCover="settingStore.hiddenCovers.radio"
        />
      </n-tab-pane>
    </n-tabs>
  </div>
</template>

<script setup lang="ts">
import { radioCatHot, radioCatRecommend } from "@/api/radio";
import type { CoverType } from "@/types/main";
import { formatCoverList } from "@/utils/format";
import { useSettingStore } from "@/stores";

const router = useRouter();
const settingStore = useSettingStore();

// 播客数据
const radioId = ref<number>(Number(router.currentRoute.value.query.id as string));
const radioName = ref<string>(router.currentRoute.value.query.name as string);
const radioHotData = ref<CoverType[]>([]);
const radioRecData = ref<CoverType[]>([]);

// 获取播客分类数据
const getRadioTypeData = async () => {
  try {
    radioHotData.value = [];
    radioRecData.value = [];
    // 获取推荐
    const [recHot, recRec] = await Promise.all([
      radioCatHot(radioId.value),
      radioCatRecommend(radioId.value),
    ]);
    // 热门数据
    radioHotData.value = formatCoverList(recHot.djRadios);
    // 推荐数据
    radioRecData.value = formatCoverList(recRec.djRadios);
  } catch (error) {
    console.error("Error getting rec radio:", error);
    window.$message.error("获取电台分类出现错误");
  }
};

onBeforeRouteUpdate((to) => {
  if (to.name !== "radio-type") return;
  radioId.value = Number(to.query.type as string);
  radioName.value = to.query.name as string;
  getRadioTypeData();
});

onActivated(() => {
  const id = Number(router.currentRoute.value.query.id as string);
  const name = router.currentRoute.value.query.name as string;
  if (id !== radioId.value || name !== radioName.value) {
    radioId.value = id;
    radioName.value = name;
    getRadioTypeData();
  }
});

onMounted(getRadioTypeData);
</script>

<style lang="scss" scoped>
@use "@/components/Common/qq/qq-shared.scss" as *;

.radio-type {
  .type-title {
    margin-top: 12px;

    .back {
      height: 36px;
      border-radius: var(--qq-radius-pill, 999px);
    }

    .title {
      margin: 16px 0 20px 0;
      font-size: 36px;
      font-weight: var(--qq-font-weight-title, 700);
    }
  }
  .tabs {
    :deep(.n-tabs-rail) {
      border-radius: var(--qq-radius-pill, 999px);
    }
    :deep(.n-tabs-tab--active) {
      color: var(--qq-primary, var(--primary-hex, #31c27c));
    }
    :deep(.n-tab-pane) {
      padding-top: 20px;
    }
  }

  // QQ 音乐风格（手机端）
  @media (max-width: 768px) {
    .type-title {
      margin-top: 4px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;

      .back {
        height: 34px;
        --n-font-size: 13px;
        --n-padding: 0 14px;
      }

      .title {
        margin: 4px 0 12px;
        font-size: var(--qq-font-title, 20px);
        font-weight: var(--qq-font-weight-strong, 600);
        line-height: 1.2;
      }
    }

    .tabs {
      :deep(.n-tabs) {
        --n-tab-font-size: 13px;
      }
      :deep(.n-tab-pane) {
        padding-top: 12px;
      }
    }
  }
}
</style>
