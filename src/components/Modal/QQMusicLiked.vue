<template>
  <div class="qq-liked">
    <div class="header">
      <n-text class="title">我的QQ喜欢</n-text>
      <n-text depth="3" class="count">共 {{ qqStore.likedSongs.length }} 首</n-text>
      <n-flex class="menu" align="center">
        <n-button
          :focusable="false"
          type="primary"
          strong
          secondary
          round
          :disabled="!qqStore.likedSongs.length"
          @click="playAll"
        >
          <template #icon>
            <SvgIcon name="Play" />
          </template>
          播放全部
        </n-button>
        <n-button
          :focusable="false"
          strong
          secondary
          round
          :loading="qqStore.likedLoading"
          @click="syncLiked"
        >
          <template #icon>
            <SvgIcon name="Refresh" />
          </template>
          同步
        </n-button>
      </n-flex>
    </div>
    <SongList
      :data="qqStore.likedSongs"
      :loading="qqStore.likedLoading"
      height="auto"
      disabledSort
    />
  </div>
</template>

<script setup lang="ts">
import { useQQMusicStore } from "@/stores";
import { usePlayerController } from "@/core/player/PlayerController";

const qqStore = useQQMusicStore();
const player = usePlayerController();

const syncLiked = async () => {
  try {
    await qqStore.loadLiked();
    window.$message.success(`已同步 ${qqStore.likedSongs.length} 首喜欢的歌曲`);
  } catch (error) {
    console.error("同步 QQ 喜欢失败:", error);
    window.$message.error(
      (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        "同步失败，请检查登录状态",
    );
  }
};

const playAll = () => {
  if (!qqStore.likedSongs.length) return;
  player.updatePlayList(qqStore.likedSongs);
};

onMounted(async () => {
  if (!qqStore.loggedIn) {
    window.$message.warning("请先登录 QQ 音乐");
    return;
  }
  if (!qqStore.likedSongs.length) {
    await syncLiked();
  }
});
</script>

<style lang="scss" scoped>
.qq-liked {
  display: flex;
  flex-direction: column;
  height: min(70vh, 640px);
  .header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-bottom: 12px;
    .title {
      font-size: 16px;
      font-weight: bold;
    }
    .count {
      font-size: 12px;
    }
    .menu {
      margin-left: auto;
      gap: 8px;
    }
  }
}
</style>
