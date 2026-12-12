<!-- QQ 风格区块标题 -->
<template>
  <div class="qq-section-header">
    <n-text class="qq-section-header__title">{{ title }}</n-text>
    <div v-if="moreText" class="qq-section-header__more" @click="emit('more')">
      <n-text>{{ moreText }}</n-text>
      <SvgIcon name="Right" :size="14" />
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    // 标题
    title: string;
    // 右侧更多文案
    moreText?: string;
  }>(),
  {
    moreText: "",
  },
);

const emit = defineEmits<{
  more: [];
}>();
</script>

<style lang="scss" scoped>
.qq-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 20px 0 12px;

  &__title {
    font-size: var(--qq-font-section, 16px);
    font-weight: 600;
  }

  &__more {
    display: flex;
    align-items: center;
    gap: 2px;
    font-size: var(--qq-font-caption, 12px);
    opacity: 0.55;
    cursor: pointer;
    transition: opacity 0.15s ease;

    &:active {
      opacity: 0.35;
    }
  }
}
</style>
