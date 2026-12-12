<template>
  <div class="kugou-liked">
    <n-flex class="header" align="center" justify="space-between">
      <n-flex align="center" size="small">
        <n-text strong>我喜欢（{{ store.likedSongs.length }}）</n-text>
        <n-text v-if="store.loggedIn" depth="3" class="nickname">{{ store.nickname }}</n-text>
      </n-flex>
      <n-flex size="small">
        <n-button size="tiny" secondary :loading="store.loading" @click="store.loadLiked()">
          同步
        </n-button>
        <n-button v-if="!store.loggedIn" size="tiny" type="primary" @click="login">
          登录酷狗
        </n-button>
        <n-button v-else size="tiny" quaternary @click="store.logout()">退出</n-button>
      </n-flex>
    </n-flex>

    <n-alert v-if="store.error" class="error" type="warning" :show-icon="false">
      {{ store.error }}
    </n-alert>

    <n-spin :show="store.loading" class="list-wrap">
      <n-empty
        v-if="!store.likedSongs.length && !store.loading"
        description="暂无喜欢歌曲，请先登录酷狗账号"
      />
      <n-list v-else hoverable clickable class="list">
        <n-list-item v-for="song in store.likedSongs" :key="song.id" @click="playSong(song)">
          <n-flex align="center" class="song" size="small">
            <n-image :src="song.cover" class="cover" preview-disabled />
            <div class="info">
              <n-text class="name" :depth="1">{{ song.name }}</n-text>
              <n-text class="artist" depth="3">{{ artistText(song.artists) }}</n-text>
            </div>
            <n-text class="duration" depth="3">{{ formatDuration(song.duration) }}</n-text>
          </n-flex>
        </n-list-item>
      </n-list>
    </n-spin>
  </div>
</template>

<script setup lang="ts">
import { useKugouStore } from "@/stores/kugou";
import { usePlayerController } from "@/core/player/PlayerController";
import { openKugouLogin } from "@/utils/kugouLogin";
import type { SongType } from "@/types/main";

const store = useKugouStore();
const player = usePlayerController();

const artistText = (artists: SongType["artists"]) => {
  if (typeof artists === "string") return artists;
  return artists.map((artist) => artist.name).join("、");
};

const formatDuration = (duration: number) => {
  const total = Math.floor((duration || 0) / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

const playSong = (song: SongType) => {
  void player.updatePlayList(store.likedSongs, song);
};

const login = () => {
  void openKugouLogin(() => {
    void store.loadLiked();
  });
};

onMounted(async () => {
  await store.restore();
  if (store.loggedIn) void store.loadLiked();
});
</script>

<style lang="scss" scoped>
.kugou-liked {
  max-height: 70vh;
  overflow: auto;

  .header {
    margin-bottom: 12px;
  }

  .nickname {
    font-size: 12px;
  }

  .error {
    margin-bottom: 10px;
  }

  .list-wrap {
    min-height: 120px;
  }

  .list {
    max-height: 60vh;
    overflow: auto;
  }

  .song {
    width: 100%;

    .cover {
      width: 44px;
      height: 44px;
      border-radius: 6px;
    }

    .info {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      gap: 2px;
    }

    .name,
    .artist {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .duration {
      font-size: 12px;
    }
  }
}
</style>
