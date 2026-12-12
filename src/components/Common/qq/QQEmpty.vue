<!-- QQ 风格空状态 -->
<template>
  <div class="qq-empty" :class="{ compact }">
    <div class="qq-empty__icon">
      <SvgIcon :name="icon" :size="compact ? 40 : 52" />
    </div>
    <n-text class="qq-empty__text">{{ description }}</n-text>
    <div v-if="$slots.default" class="qq-empty__action">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    // 图标名称
    icon?: string;
    // 提示文案
    description?: string;
    // 紧凑模式
    compact?: boolean;
  }>(),
  {
    icon: "MusicList",
    description: "暂无内容",
    compact: false,
  },
);
</script>

<style lang="scss" scoped>
.qq-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 56px 24px;

  &.compact {
    gap: 10px;
    padding: 32px 20px;
  }

  &__icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 88px;
    height: 88px;
    border-radius: 50%;
    color: var(--qq-primary, #31c27c);
    background-color: var(--qq-primary-weak, rgba(49, 194, 124, 0.12));
  }

  &.compact &__icon {
    width: 64px;
    height: 64px;
  }

  &__text {
    font-size: var(--qq-font-body, 14px);
    line-height: 1.5;
    color: var(--qq-text-2, inherit);
    text-align: center;
  }

  &__action {
    margin-top: 4px;

    :deep(.n-button) {
      border-radius: var(--qq-radius-pill, 999px);
    }
  }
}
</style>
