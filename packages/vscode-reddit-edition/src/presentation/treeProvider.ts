import * as vscode from 'vscode';
import { IRedditClient, ITranslationService, RedditPost } from '@/domain';
import { Config } from '@/infrastructure/utils/config';
import { Logger } from '@/infrastructure/utils/logger';

type TreeNode = SubredditNode | PostNode | LoadMoreNode;

interface SubredditNode {
  type: 'subreddit';
  name: string;
}

interface PostNode {
  type: 'post';
  id: string;
  subreddit: string;
  title: string;
  post: RedditPost;
}

interface LoadMoreNode {
  type: 'loadMore';
  subreddit: string;
}

interface SubredditState {
  posts: RedditPost[];
  after: string | null;
  translatedTitles?: string[];
  translationPending?: boolean;
}

export class RedditTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private readonly changeEmitter = new vscode.EventEmitter<TreeNode | undefined>();
  readonly onDidChangeTreeData = this.changeEmitter.event;

  private readonly subreddits = new Map<string, SubredditState>();

  constructor(
    private readonly client: IRedditClient,
    private readonly translator: ITranslationService,
    private config: Config
  ) {}

  getTreeItem(element: TreeNode): vscode.TreeItem {
    switch (element.type) {
      case 'subreddit': {
        const item = new vscode.TreeItem(element.name, vscode.TreeItemCollapsibleState.Collapsed);
        item.iconPath = vscode.ThemeIcon.Folder;
        item.contextValue = 'subreddit';
        return item;
      }
      case 'loadMore': {
        const item = new vscode.TreeItem('加载更多...', vscode.TreeItemCollapsibleState.None);
        item.iconPath = new vscode.ThemeIcon('ellipsis');
        item.command = {
          command: 'logViewer.loadMorePosts',
          title: 'Load More',
          arguments: [element]
        };
        item.contextValue = 'loadMore';
        return item;
      }
      case 'post': {
        const item = new vscode.TreeItem(`[LOG] ${element.title}`, vscode.TreeItemCollapsibleState.None);
        item.iconPath = vscode.ThemeIcon.File;
        item.command = {
          command: 'vscode.open',
          title: 'Open Log',
          arguments: [vscode.Uri.parse(`stealth-log:/r/${element.subreddit}/${element.id}.log`)]
        };
        item.tooltip = element.title;
        return item;
      }
    }
  }

  async getChildren(element?: TreeNode): Promise<TreeNode[]> {
    if (!element) {
      return this.config.subreddits.map((name) => ({ type: 'subreddit', name }));
    }
    if (element.type !== 'subreddit') {
      return [];
    }

    let state = this.subreddits.get(element.name);
    if (!state) {
      try {
        const result = await this.client.fetchSubreddit(element.name);
        state = { posts: result.posts, after: result.after };
        this.subreddits.set(element.name, state);
      } catch (error) {
        Logger.error(`Failed to load subreddit ${element.name}`, error);
        void vscode.window.showErrorMessage(`Failed to load logs: ${error}`);
        return [];
      }
    }

    this.ensureTitleTranslations(element.name, state, element);
    const nodes: TreeNode[] = state.posts.map((post, index) => ({
      type: 'post',
      id: post.id,
      subreddit: element.name,
      title: state.translatedTitles?.[index] || post.title,
      post
    }));

    if (state.after) {
      nodes.push({ type: 'loadMore', subreddit: element.name });
    }
    return nodes;
  }

  refresh(subreddit?: string): void {
    if (subreddit) {
      this.subreddits.delete(subreddit);
    } else {
      this.subreddits.clear();
    }
    this.changeEmitter.fire(undefined);
  }

  async loadMorePosts(subreddit: string): Promise<void> {
    const state = this.subreddits.get(subreddit);
    if (!state?.after) {
      return;
    }

    try {
      const result = await this.client.fetchSubreddit(subreddit, state.after);
      state.posts.push(...result.posts);
      state.after = result.after;
      this.changeEmitter.fire(undefined);
    } catch (error) {
      Logger.error(`Failed to load more posts for ${subreddit}`, error);
      void vscode.window.showErrorMessage(`Failed to load more logs: ${error}`);
    }
  }

  updateConfig(config: Config): void {
    const subredditsChanged = config.subreddits.join('\n') !== this.config.subreddits.join('\n');
    this.config = config;
    if (subredditsChanged) {
      this.refresh();
    }
  }

  dispose(): void {
    this.changeEmitter.dispose();
  }

  /**
   * 标题翻译按帖子增量补齐；失败时写入原文标题，避免同一批标题反复请求。
   */
  private ensureTitleTranslations(
    subreddit: string,
    state: SubredditState,
    node: SubredditNode
  ): void {
    if (state.translationPending) {
      return;
    }

    const startIndex = state.translatedTitles?.length ?? 0;
    if (startIndex >= state.posts.length) {
      return;
    }

    const titles = state.posts.slice(startIndex).map((post) => post.title);
    state.translationPending = true;

    this.translator.translateTitles(titles)
      .then((translated) => {
        if (this.subreddits.get(subreddit) !== state) {
          return;
        }
        state.translatedTitles = [
          ...(state.translatedTitles ?? []),
          ...titles.map((title, index) => translated[index] || title)
        ];
      })
      .catch((error) => {
        Logger.error(`Failed to translate titles for ${subreddit}`, error);
        if (this.subreddits.get(subreddit) === state) {
          state.translatedTitles = [
            ...(state.translatedTitles ?? []),
            ...titles
          ];
        }
      })
      .finally(() => {
        state.translationPending = false;
        if (this.subreddits.get(subreddit) === state) {
          this.changeEmitter.fire(node);
        }
      });
  }
}
