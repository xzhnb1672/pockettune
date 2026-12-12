<template>
  <n-empty :description="description" class="search-platform-empty" size="large">
    <template #icon>
      <SvgIcon name="SearchOff" />
    </template>
  </n-empty>
</template>

<script setup lang="ts">
defineProps<{
  description: string;
}>();
</script>

<style lang="scss" scoped>
.search-platform-empty {
  margin-top: 60px;
}
</style>
