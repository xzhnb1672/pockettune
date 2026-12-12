<!-- QQ 风格快捷宫格 -->
<template>
  <div class="qq-quick-grid">
    <button
      v-for="item in items"
      :key="item.key"
      class="qq-quick-grid__item"
      type="button"
      @click="emit('select', item.key)"
    >
      <span class="qq-quick-grid__icon">
        <SvgIcon :name="item.icon" :size="24" />
      </span>
      <n-text class="qq-quick-grid__label">{{ item.label }}</n-text>
    </button>
  </div>
</template>

<script setup lang="ts">
export interface QQQuickGridItem {
  // 唯一标识
  key: string;
  // 文本
  label: string;
  // 图标
  icon: string;
}

defineProps<{
  // 宫格数据
  items: QQQuickGridItem[];
}>();

const emit = defineEmits<{
  select: [key: string];
}>();
</script>

<style lang="scss" scoped>
.qq-quick-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 14px 8px;
  border-radius: var(--qq-radius-l, 16px);
  background-color: var(--qq-surface, var(--surface-container-hex, #ffffff));
  box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));

  &__item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 6px 0;
    border: none;
    background: transparent;
    font: inherit;
    cursor: pointer;
    transition: transform 0.15s ease;

    &:active {
      transform: scale(0.94);
    }
  }

  &__icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 46px;
    height: 46px;
    border-radius: 50%;
    color: var(--qq-primary, var(--primary-hex, #31c27c));
    background-color: var(--qq-primary-weak, rgba(49, 194, 124, 0.12));
  }

  &__label {
    max-width: 100%;
    font-size: var(--qq-font-caption, 12px);
    line-height: 1.2;
    color: var(--qq-text-2, inherit);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
