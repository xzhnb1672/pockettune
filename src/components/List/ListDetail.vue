<!-- 通用列表详情 -->
<template>
  <div :class="['list-detail', { small: listScrolling }]">
    <Transition name="fade">
      <div v-if="detailData" :class="['detail', { 'has-hero': heroEnabled }]">
        <!-- 模糊封面背景 -->
        <QQHeroBackdrop v-if="heroEnabled" class="detail-backdrop" :cover="resolvedHeaderCover" />
        <div class="cover" v-if="!settingStore.hiddenCovers.list">
          <n-image
            :src="resolvedHeaderCover"
            :previewed-img-props="{ style: { borderRadius: '8px' } }"
            :preview-src="detailData.cover"
            :renderToolbar="renderToolbar"
            show-toolbar-tooltip
            class="cover-img"
            @load="coverLoaded"
          >
            <template #placeholder>
              <div class="cover-loading">
                <img src="/images/album.jpg?asset" class="loading-img" alt="loading-img" />
              </div>
            </template>
          </n-image>
          <!-- 封面背板 （与主图同 source，复用同一 blob URL、共享引用计数） -->
          <n-image class="cover-shadow" preview-disabled :src="resolvedHeaderCover" />
          <!-- 遮罩 -->
          <div v-if="config.showCoverMask" class="cover-mask" />
          <!-- 播放量 -->
          <div v-if="config.showPlayCount && detailData.playCount" class="play-count">
            <SvgIcon name="Play" />
            <span class="num">{{ formatNumber(detailData.playCount || 0) }}</span>
          </div>
        </div>
        <div class="data">
          <n-h2 class="name text-hidden">
            <n-ellipsis
              v-if="config.titleType === 'ellipsis'"
              :line-clamp="1"
              :tooltip="{ placement: 'bottom' }"
            >
              {{ titleText }}
            </n-ellipsis>
            <template v-else>
              {{ titleText }}
              <!-- 隐私歌单 -->
              <n-popover v-if="detailData?.privacy === 10" :show-arrow="false" placement="right">
                <template #trigger>
                  <SvgIcon :depth="3" name="EyeLock" size="22" />
                </template>
                <n-text>隐私歌单</n-text>
              </n-popover>
            </template>
          </n-h2>
          <n-collapse-transition :show="!listScrolling" class="collapse">
            <!-- 简介 -->
            <n-text
              v-if="detailData.description && settingStore.playlistPageElements.description"
              class="description text-hidden"
              @click="handleDescriptionClick"
            >
              {{ detailData.description }}
            </n-text>
            <!-- 信息 -->
            <n-flex class="meta">
              <!-- 艺术家/创建者 -->
              <div
                v-if="
                  (config.showArtist || config.showCreator) &&
                  settingStore.playlistPageElements.creator
                "
                class="item"
              >
                <SvgIcon name="Person" :depth="3" />
                <div
                  v-if="config.showArtist && Array.isArray(detailData.artists)"
                  class="artists text-hidden"
                >
                  <n-text
                    v-for="(ar, arIndex) in detailData.artists"
                    :key="arIndex"
                    class="ar"
                    @click="openJumpArtist(detailData.artists, ar.id)"
                  >
                    {{
                      settingStore.hideBracketedContent
                        ? removeBrackets(ar.name)
                        : ar.name || "未知艺术家"
                    }}
                  </n-text>
                </div>
                <div
                  v-else-if="config.showArtist"
                  class="artists text-hidden"
                  @click="openJumpArtist(detailData.artists || '')"
                >
                  <n-text class="ar">
                    {{
                      settingStore.hideBracketedContent
                        ? removeBrackets(
                            typeof detailData.artists === "string" ? detailData.artists : undefined,
                          )
                        : detailData.artists || "未知艺术家"
                    }}
                  </n-text>
                </div>
                <n-text v-else-if="config.showCreator">
                  {{ detailData.creator?.name || "未知用户名" }}
                </n-text>
              </div>
              <!-- 歌曲数量 -->
              <div v-if="config.showCount" class="item">
                <SvgIcon name="Music" :depth="3" />
                <n-text>{{ detailData.count }}</n-text>
              </div>
              <!-- 更新时间 -->
              <div
                v-if="detailData.updateTime && settingStore.playlistPageElements.time"
                class="item"
              >
                <SvgIcon name="Update" :depth="3" />
                <n-text>{{ formatTimestamp(detailData.updateTime) }}</n-text>
              </div>
              <!-- 创建时间 -->
              <div
                v-else-if="detailData.createTime && settingStore.playlistPageElements.time"
                class="item"
              >
                <SvgIcon name="Time" :depth="3" />
                <n-text>{{ formatTimestamp(detailData.createTime) }}</n-text>
              </div>
              <!-- 标签 -->
              <div
                v-if="detailData.tags?.length && settingStore.playlistPageElements.tags"
                class="item hidden"
              >
                <SvgIcon name="Tag" :depth="3" />
                <n-flex class="tags">
                  <n-tag
                    v-for="(item, index) in detailData.tags"
                    :key="index"
                    :bordered="false"
                    round
                    @click="handleTagClick(item)"
                  >
                    {{ item }}
                  </n-tag>
                </n-flex>
              </div>
            </n-flex>
          </n-collapse-transition>
          <n-flex class="menu" justify="space-between">
            <n-flex class="left" align="flex-end">
              <!-- 播放按钮 -->
              <n-button
                :focusable="false"
                :disabled="loading"
                :loading="loading"
                type="primary"
                strong
                round
                @click="handlePlayAll"
              >
                <template #icon>
                  <SvgIcon name="Play" />
                </template>
                {{ playButtonText }}
              </n-button>
              <!-- 自定义按钮插槽 -->
              <slot name="action-buttons" :detail-data="detailData" />
              <!-- 更多操作 -->
              <n-dropdown
                v-if="moreOptions?.length"
                :options="moreOptions"
                trigger="click"
                placement="bottom-start"
              >
                <n-button :focusable="false" class="more" circle strong secondary>
                  <template #icon>
                    <SvgIcon name="List" />
                  </template>
                </n-button>
              </n-dropdown>
            </n-flex>
            <n-flex class="right" :align="config.searchAlign || 'center'">
              <!-- 模糊搜索 -->
              <n-input
                v-if="showSearch && listData?.length"
                :value="searchValue"
                :input-props="{ autocomplete: 'off' }"
                class="search"
                placeholder="模糊搜索"
                clearable
                round
                @update:value="handleSearch"
              >
                <template #prefix>
                  <SvgIcon name="Search" />
                </template>
              </n-input>
              <!-- 查看评论 -->
              <n-tabs
                v-if="!hideCommentTab"
                v-model:value="currentTab"
                class="tabs"
                type="segment"
                @update:value="handleTabChange"
              >
                <n-tab name="songs">
                  歌曲
                  <n-text v-if="detailData?.count" class="count" depth="3">
                    {{ detailData?.count }}
                  </n-text>
                </n-tab>
                <n-tab name="comments">
                  评论
                  <n-text v-if="detailData?.commentCount" class="count" depth="3">
                    {{ formatCommentCount(detailData.commentCount) }}
                  </n-text>
                </n-tab>
              </n-tabs>
            </n-flex>
          </n-flex>
        </div>
      </div>
      <div v-else class="detail">
        <n-skeleton class="cover" />
        <div class="data">
          <n-skeleton :repeat="4" text />
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import type { CoverType, SongType } from "@/types/main";
import type { DropdownOption } from "naive-ui";
import { useCoverCache } from "@/composables/useCoverCache";
import { coverLoaded, formatNumber } from "@/utils/helper";
import { removeBrackets, formatCommentCount } from "@/utils/format";
import { renderToolbar } from "@/utils/meta";
import { formatTimestamp } from "@/utils/time";
import { openDescModal, openJumpArtist } from "@/utils/modal";
import { useSettingStore } from "@/stores";
import QQHeroBackdrop from "@/components/Common/qq/QQHeroBackdrop.vue";

interface ListDetailConfig {
  // 标题类型
  titleType?: "ellipsis" | "normal";
  // 显示项
  showCoverMask?: boolean;
  showPlayCount?: boolean;
  showArtist?: boolean;
  showCreator?: boolean;
  showCount?: boolean;
  // 搜索框对齐方式
  searchAlign?: "center" | "flex-end";
}

interface Props {
  detailData: CoverType | null;
  listData: SongType[];
  loading: boolean;
  listScrolling: boolean;
  searchValue: string;
  showSearch?: boolean;
  hideCommentTab?: boolean;
  config: ListDetailConfig;
  titleText?: string;
  playButtonText?: string;
  moreOptions?: DropdownOption[];
}

const props = withDefaults(defineProps<Props>(), {
  showSearch: true,
  hideCommentTab: false,
  titleText: "",
  playButtonText: "播放",
  moreOptions: () => [],
});

const emit = defineEmits<{
  "update:searchValue": [value: string];
  "play-all": [];
  "tab-change": [value: "songs" | "comments"];
}>();

const router = useRouter();
const settingStore = useSettingStore();

// 头部大封面走 list-covers 本地缓存：命中返 blob URL，未命中返原 url 同时后台下载入档。
// preview-src 仍用原始 url（预览低频次，误差可接受）。
const headerCoverSrc = computed(() => props.detailData?.coverSize?.m || props.detailData?.cover);
const cachedHeaderCover = useCoverCache(headerCoverSrc, "list-covers");
const resolvedHeaderCover = computed(() => cachedHeaderCover.value || headerCoverSrc.value);

// 是否启用模糊封面背景
const heroEnabled = computed(() => !settingStore.hiddenCovers.list && !!resolvedHeaderCover.value);

// 当前 tab
const currentTab = ref<"songs" | "comments">("songs");

// 切换资源时重置 tab
watch(
  () => props.detailData?.id,
  () => {
    currentTab.value = "songs";
  },
);

// 标题文本
const titleText = computed(() => {
  if (props.titleText) return props.titleText;
  return props.detailData?.name || "未知";
});

// 处理播放全部
const handlePlayAll = () => {
  emit("play-all");
};

// 处理搜索
const handleSearch = (val: string) => {
  if ((!val || !val.trim()) && !props.searchValue) return;
  emit("update:searchValue", val);
};

// 处理标签点击
const handleTagClick = (tag: string) => {
  router.push({
    name: "discover-playlists",
    query: { cat: tag },
  });
};

// 处理描述点击
const handleDescriptionClick = () => {
  if (props.detailData?.description) {
    const title =
      props.titleText || (props.config.titleType === "ellipsis" ? "专辑简介" : "节目简介");
    openDescModal(props.detailData.description, title);
  }
};

// 处理 tab 切换
const handleTabChange = (value: "songs" | "comments") => {
  currentTab.value = value;
  emit("tab-change", value);
};
</script>

<style lang="scss" scoped>
@use "@/components/Common/qq/qq-shared.scss" as *;

.list-detail {
  @include qq-primary-button;
  display: flex;
  flex-direction: column;
  .detail-backdrop {
    display: none;
  }
  .detail {
    position: absolute;
    display: flex;
    height: 240px;
    width: 100%;
    padding: 12px 0 24px 0;
    will-change: height, opacity;
    z-index: 1;
    transition:
      height 0.3s,
      opacity 0.3s;
    .cover {
      position: relative;
      display: flex;
      width: auto;
      height: 100%;
      aspect-ratio: 1/1;
      margin-right: 20px;
      border-radius: 8px;
      transition:
        opacity 0.3s,
        margin 0.3s,
        transform 0.3s;
      :deep(img) {
        width: 100%;
        height: 100%;
        opacity: 0;
        transition: opacity 0.35s ease-in-out;
      }
      .cover-img {
        border-radius: 8px;
        overflow: hidden;
        z-index: 1;
        transition:
          opacity 0.3s,
          filter 0.3s,
          transform 0.3s;
      }
      .cover-shadow {
        position: absolute;
        top: 6px;
        height: 100%;
        width: 100%;
        filter: blur(12px) opacity(0.6);
        transform: scale(0.92, 0.96);
        z-index: 0;
        background-size: cover;
        aspect-ratio: 1/1;
        :deep(img) {
          opacity: 1;
        }
      }
      .cover-mask {
        position: absolute;
        top: 0;
        left: 0;
        height: 30%;
        width: 100%;
        border-radius: 8px;
        overflow: hidden;
        z-index: 1;
        background: linear-gradient(rgba(0, 0, 0, 0.3), rgba(0, 0, 0, 0));
        transition: opacity 0.3s;
      }
      .play-count {
        position: absolute;
        display: flex;
        align-items: center;
        top: 10px;
        right: 12px;
        color: #fff;
        font-weight: bold;
        z-index: 2;
        transition: opacity 0.3s;
        .n-icon {
          color: #fff;
          font-size: 16px;
          margin-right: 4px;
        }
      }
      &:active {
        transform: scale(0.98);
      }
    }
    .data {
      position: relative;
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      padding-right: 60px;
      overflow: hidden;
      :deep(.n-skeleton) {
        margin-bottom: 12px;
        border-radius: 8px;
        height: 32px;
      }
      .description {
        margin-bottom: 8px;
        cursor: pointer;
      }
      .name {
        font-size: 30px;
        font-weight: bold;
        margin-bottom: 12px;
        flex-shrink: 0;
        transition:
          font-size 0.3s var(--n-bezier),
          color 0.3s var(--n-bezier);
        .n-icon {
          cursor: pointer;
          transform: translateY(2px);
        }
      }
      .collapse {
        margin-bottom: 12px;
        min-height: 0;
        overflow: hidden;
      }
      .meta {
        .item {
          display: flex;
          align-items: center;
          .n-icon {
            font-size: 20px;
            margin-right: 4px;
          }
          .ar {
            display: inline-flex;
            cursor: pointer;
            &::after {
              content: "/";
              margin: 0 4px;
            }
            &:last-child {
              &::after {
                display: none;
              }
            }
          }
          .tags {
            margin-left: 4px;
            .n-tag {
              font-size: 13px;
              padding: 0 16px;
              line-height: 0;
              cursor: pointer;
              transition:
                transform 0.3s,
                background-color 0.3s,
                color 0.3s;
              &:hover {
                background-color: rgba(var(--primary), 0.14);
              }
              &:active {
                transform: scale(0.95);
              }
            }
          }
        }
      }
      .menu {
        width: 100%;
        margin-top: auto;
        flex-shrink: 0;
        row-gap: 8px;
        :deep(.n-button) {
          height: 40px;
          transition: all 0.3s var(--n-bezier);
        }
        .more {
          width: 40px;
        }
        .search {
          height: 40px;
          width: 130px;
          display: flex;
          align-items: center;
          border-radius: 25px;
          transition: all 0.3s var(--n-bezier);
          &.n-input--focus {
            width: 200px;
          }
        }
        .tabs {
          width: 200px;
          --n-tab-border-radius: 25px !important;
          :deep(.n-tabs-rail) {
            outline: 1px solid var(--n-tab-color-segment);
          }
          .count {
            line-height: normal;
            font-size: 12px;
            margin-left: 2px;
            transform: translateY(-4px);
          }
        }
      }
      @media (max-width: 1200px) {
        padding-right: 0;
        .menu {
          .search {
            display: none !important;
          }
          .tabs {
            width: 176px;
          }
        }
      }
      @media (max-width: 768px) {
        .right {
          display: none !important;
        }
        .hidden {
          display: none !important;
        }
      }
    }
    @media (max-width: 768px) {
      height: 168px;
      padding: 10px 0 16px 0;
      .cover {
        margin-right: 10px;
      }
      .data {
        padding-right: 16px;
        .name {
          font-size: 20px;
          margin-bottom: 6px;
        }
        .menu {
          :deep(.n-button) {
            height: 32px;
            --n-font-size: 13px;
            --n-padding: 0 12px;
            --n-icon-size: 16px;
          }
        }
      }
    }
  }
  &.small {
    .detail {
      height: 120px;
      .cover {
        margin-right: 12px;
        .cover-mask,
        .play-count {
          opacity: 0;
        }
      }
      .data {
        .name {
          font-size: 22px;
        }
        .menu {
          :deep(.n-button),
          .search,
          .tabs {
            height: 32px;
            --n-font-size: 13px;
            --n-padding: 0 14px;
            --n-icon-size: 16px;
            --n-tab-font-size: 13px;
            --n-tab-padding: 2px 0;
          }
        }
      }
    }
  }

  // QQ 音乐风格（手机端）
  @media (max-width: 767px) {
    .detail {
      // 高度随内容自适应：按钮换行时头图整体变高，避免 overflow 裁切。
      // min-height 保持原 172px 高度，正常内容不会占用下方歌曲列表预留的 180px。
      height: auto;
      min-height: 172px;
      padding: 8px 0 12px;

      // 模糊封面头图
      &.has-hero {
        @include qq-detail-hero;
        @include qq-detail-hero-text;

        .cover {
          box-shadow: var(--qq-shadow-float, 0 6px 24px rgba(0, 0, 0, 0.12));
        }

        .description,
        .meta {
          opacity: 0.85;
        }

        .menu :deep(.n-button:not(.n-button--primary-type)) {
          --n-text-color: rgba(255, 255, 255, 0.92);
          --n-text-color-hover: #ffffff;
          --n-text-color-pressed: #ffffff;
          --n-border: 1px solid rgba(255, 255, 255, 0.24);
          --n-border-hover: 1px solid rgba(255, 255, 255, 0.4);
          --n-color: rgba(255, 255, 255, 0.12);
          --n-color-hover: rgba(255, 255, 255, 0.2);
          --n-color-pressed: rgba(255, 255, 255, 0.2);
        }
      }

      .cover {
        // 手机端固定小封面：把宽度让给 .data，避免封面按 172px 高度撑到 146px
        flex: 0 0 88px;
        width: 88px;
        min-width: 88px;
        height: 88px;
        border-radius: var(--qq-radius-m, 12px);
        margin-right: 12px;
      }

      .data {
        padding-right: 0;
        // 不再裁切内容，交给 .detail 的自适应高度处理
        overflow: visible;

        .name {
          font-size: 18px;
          font-weight: 600;
          margin-bottom: 6px;
        }

        .description {
          font-size: 12px;
          opacity: 0.6;
          margin-bottom: 6px;
        }

        // 简介（单行 line-clamp）+ 元信息不再被 flex 压缩裁切
        .collapse {
          flex: 0 0 auto;
          min-height: 0;
          margin-bottom: 8px;
          overflow: visible;
        }

        .meta {
          gap: 8px;
          font-size: 12px;
          opacity: 0.6;
        }

        .menu {
          row-gap: 6px;

          // 压缩按钮尺寸，保证 320px 宽度下播放/插槽按钮/更多仍能单行放下
          .left {
            gap: 6px !important;
          }

          :deep(.n-button) {
            height: 32px;
            --n-font-size: 12px;
            --n-icon-size: 14px;
            --n-padding: 0 6px;
            border-radius: var(--qq-radius-pill, 999px);
          }

          .more {
            width: 32px;
          }

          .search {
            height: 32px;
            border-radius: var(--qq-radius-pill, 999px);
          }

          .tabs {
            height: 32px;
            --n-tab-border-radius: 999px !important;
          }
        }
      }
    }

    &.small .detail {
      height: 120px;
      min-height: 0;
    }
  }
}
</style>
