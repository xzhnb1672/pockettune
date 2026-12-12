<!-- QQ 风格详情页头背景：封面模糊 + 深色遮罩 -->
<template>
  <div class="qq-hero-backdrop" aria-hidden="true">
    <div v-if="cover" class="qq-hero-backdrop__image" :style="imageStyle" />
    <div class="qq-hero-backdrop__scrim" />
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    // 封面地址
    cover?: string;
    // 模糊强度
    blur?: number;
    // 封面透明度
    opacity?: number;
  }>(),
  {
    cover: "",
    blur: 26,
    opacity: 0.55,
  },
);

// 背景样式
const imageStyle = computed(() => ({
  backgroundImage: `url("${props.cover}")`,
  filter: `blur(${props.blur}px) saturate(1.15)`,
  opacity: String(props.opacity),
}));
</script>

<style lang="scss" scoped>
.qq-hero-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;

  &__image {
    position: absolute;
    inset: -24%;
    background-position: center;
    background-size: cover;
    transform: scale(1.05);
    transition: opacity 0.4s ease;
  }

  &__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(0, 0, 0, 0.42) 0%,
      rgba(0, 0, 0, 0.24) 52%,
      rgba(0, 0, 0, 0.52) 100%
    );
  }
}
</style>
