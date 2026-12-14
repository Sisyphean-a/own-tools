import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

/**
 * 搜索结果接口
 */
export interface SearchResult {
    filePath: string;
    relativePath: string;
    matches: KeywordMatch[];
    fileSize: number;
    preview?: FilePreview;
    lastModified?: Date;
    fileType?: string;
}

/**
 * 关键词匹配信息
 */
export interface KeywordMatch {
    keyword: string;
    positions: MatchPosition[];
}

/**
 * 匹配位置信息
 */
export interface MatchPosition {
    line: number;
    column: number;
    lineText: string;
}

/**
 * 文件预览信息
 */
export interface FilePreview {
    snippets: PreviewSnippet[];
    totalLines: number;
    encoding?: string;
}

/**
 * 预览片段
 */
export interface PreviewSnippet {
    startLine: number;
    endLine: number;
    content: string;
    highlightedContent: string;
    matchedKeywords: string[];
}

/**
 * 获取配置项
 */
export function getConfiguration() {
    const config = vscode.workspace.getConfiguration('intersectionSearch');
    return {
        ignorePatterns: config.get<string[]>('ignorePatterns', [
            '**/node_modules/**',
            '**/.git/**',
            '**/dist/**',
            '**/build/**',
            '**/*.min.js',
            '**/*.map'
        ]),
        caseSensitive: config.get<boolean>('caseSensitive', false),
        wholeWord: config.get<boolean>('wholeWord', false),
        maxFileSize: config.get<number>('maxFileSize', 1024), // 1024KB
        includePatterns: config.get<string[]>('includePatterns', [
            '**/*.js', '**/*.ts', '**/*.jsx', '**/*.jsp', '**/*.tsx',
            '**/*.vue', '**/*.html', '**/*.css', '**/*.scss',
            '**/*.less', '**/*.json', '**/*.md', '**/*.txt',
            '**/*.py', '**/*.java', '**/*.c', '**/*.cpp',
            '**/*.h', '**/*.php', '**/*.rb', '**/*.go',
            '**/*.rs', '**/*.xml', '**/*.yaml', '**/*.yml'
        ])
    };
}

/**
 * 转义正则表达式特殊字符
 */
function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 检查文件是否包含所有关键词
 */
export async function containsAllKeywords(
    filePath: string,
    keywords: string[],
    caseSensitive: boolean = false,
    wholeWord: boolean = false
): Promise<SearchResult | null> {
    try {
        // 检查文件大小
        const stats = await fs.promises.stat(filePath);
        const config = getConfiguration();
        
        if (stats.size > config.maxFileSize * 1024) {
            return null; // 文件太大，跳过
        }

        // 对于大文件，先使用流式预检查
        if (stats.size > 100 * 1024) { // 100KB以上的文件使用流式预检查
            const hasAllKeywords = await containsKeywordsStream(filePath, keywords, caseSensitive);
            if (!hasAllKeywords) {
                return null; // 不包含所有关键词，跳过详细处理
            }
        }

        // 使用流式处理读取文件内容
        const { content, lines } = await readFileWithStream(filePath, config.maxFileSize * 1024);
        
        // 准备搜索用的关键词
        const searchKeywords = caseSensitive ? keywords : keywords.map(k => k.toLowerCase());
        const searchContent = caseSensitive ? content : content.toLowerCase();
        
        // 检查是否包含所有关键词
        const allMatches: KeywordMatch[] = [];
        
        for (const originalKeyword of keywords) {
            const searchKeyword = caseSensitive ? originalKeyword : originalKeyword.toLowerCase();

            // 检查是否包含关键词（考虑全字匹配）
            let hasKeyword = false;
            if (wholeWord) {
                // 全字匹配：使用正则表达式检查
                const wordRegex = new RegExp(`\\b${escapeRegExp(searchKeyword)}\\b`, caseSensitive ? 'g' : 'gi');
                hasKeyword = wordRegex.test(searchContent);
            } else {
                // 普通匹配：简单包含检查
                hasKeyword = searchContent.includes(searchKeyword);
            }

            if (!hasKeyword) {
                return null; // 不包含某个关键词，直接返回
            }

            // 找到所有匹配位置
            const positions = findKeywordPositions(lines, originalKeyword, caseSensitive, wholeWord);
            if (positions.length > 0) {
                allMatches.push({
                    keyword: originalKeyword,
                    positions
                });
            }
        }
        
        // 如果所有关键词都找到了，返回结果
        if (allMatches.length === keywords.length) {
            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
            const relativePath = workspaceFolder
                ? path.relative(workspaceFolder.uri.fsPath, filePath)
                : filePath;

            // 生成文件预览
            const preview = generateFilePreview(lines, allMatches, keywords);

            return {
                filePath,
                relativePath,
                matches: allMatches,
                fileSize: stats.size,
                preview,
                lastModified: stats.mtime,
                fileType: path.extname(filePath).toLowerCase()
            };
        }
        
        return null;
    } catch (error) {
        console.error(`读取文件失败: ${filePath}`, error);
        return null;
    }
}

/**
 * 在文本行中查找关键词的所有位置
 */
function findKeywordPositions(
    lines: string[],
    keyword: string,
    caseSensitive: boolean,
    wholeWord: boolean = false
): MatchPosition[] {
    const positions: MatchPosition[] = [];

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex];

        if (wholeWord) {
            // 全字匹配：使用正则表达式
            const flags = caseSensitive ? 'g' : 'gi';
            const regex = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, flags);
            let match;

            while ((match = regex.exec(line)) !== null) {
                positions.push({
                    line: lineIndex + 1, // VSCode使用1基索引
                    column: match.index + 1,
                    lineText: line.trim()
                });
            }
        } else {
            // 普通匹配：简单字符串搜索
            const searchKeyword = caseSensitive ? keyword : keyword.toLowerCase();
            const searchLine = caseSensitive ? line : line.toLowerCase();

            let columnIndex = 0;
            while (true) {
                const foundIndex = searchLine.indexOf(searchKeyword, columnIndex);
                if (foundIndex === -1) {
                    break;
                }

                positions.push({
                    line: lineIndex + 1, // VSCode使用1基索引
                    column: foundIndex + 1,
                    lineText: line.trim()
                });

                columnIndex = foundIndex + 1;
            }
        }
    }
    
    return positions;
}

/**
 * 检查文件路径是否应该被忽略
 */
export function shouldIgnoreFile(filePath: string, ignorePatterns: string[]): boolean {
    const relativePath = vscode.workspace.asRelativePath(filePath);
    
    for (const pattern of ignorePatterns) {
        // 简单的glob模式匹配
        if (matchGlobPattern(relativePath, pattern)) {
            return true;
        }
    }
    
    return false;
}

/**
 * 简单的glob模式匹配
 */
function matchGlobPattern(path: string, pattern: string): boolean {
    // 将glob模式转换为正则表达式
    const regexPattern = pattern
        .replace(/\*\*/g, '.*')  // ** 匹配任意路径
        .replace(/\*/g, '[^/]*') // * 匹配除路径分隔符外的任意字符
        .replace(/\?/g, '[^/]'); // ? 匹配单个字符

    const regex = new RegExp(`^${regexPattern}$`);
    return regex.test(path.replace(/\\/g, '/'));
}

/**
 * 生成文件预览信息
 */
function generateFilePreview(lines: string[], allMatches: KeywordMatch[], keywords: string[]): FilePreview {
    const snippets: PreviewSnippet[] = [];
    const contextLines = 2; // 上下文行数
    const maxSnippets = 5; // 最大预览片段数

    // 收集所有匹配行号
    const matchedLines = new Set<number>();
    allMatches.forEach(match => {
        match.positions.forEach(pos => {
            matchedLines.add(pos.line);
        });
    });

    // 按行号排序
    const sortedLines = Array.from(matchedLines).sort((a, b) => a - b);

    // 合并相近的行，生成预览片段
    let currentSnippet: { start: number; end: number; lines: number[] } | null = null;
    const snippetGroups: { start: number; end: number; lines: number[] }[] = [];

    for (const lineNum of sortedLines) {
        const snippetStart = Math.max(0, lineNum - contextLines);
        const snippetEnd = Math.min(lines.length - 1, lineNum + contextLines);

        if (currentSnippet && snippetStart <= currentSnippet.end + 1) {
            // 合并到当前片段
            currentSnippet.end = snippetEnd;
            currentSnippet.lines.push(lineNum);
        } else {
            // 创建新片段
            if (currentSnippet) {
                snippetGroups.push(currentSnippet);
            }
            currentSnippet = {
                start: snippetStart,
                end: snippetEnd,
                lines: [lineNum]
            };
        }

        if (snippetGroups.length >= maxSnippets) {
            break;
        }
    }

    if (currentSnippet && snippetGroups.length < maxSnippets) {
        snippetGroups.push(currentSnippet);
    }

    // 生成预览片段
    for (const group of snippetGroups) {
        const content = lines.slice(group.start, group.end + 1).join('\n');
        const highlightedContent = highlightKeywords(content, keywords, group.start);
        const matchedKeywords = getMatchedKeywordsInRange(allMatches, group.start, group.end);

        snippets.push({
            startLine: group.start + 1, // 转换为1基索引
            endLine: group.end + 1,
            content,
            highlightedContent,
            matchedKeywords
        });
    }

    return {
        snippets,
        totalLines: lines.length,
        encoding: 'utf8'
    };
}

/**
 * 高亮关键词
 */
function highlightKeywords(content: string, keywords: string[], startLine: number): string {
    let highlighted = content;
    const lines = content.split('\n');

    // 为每个关键词添加高亮标记
    keywords.forEach((keyword, index) => {
        const regex = new RegExp(`(${escapeRegExp(keyword)})`, 'gi');
        highlighted = highlighted.replace(regex, `<mark class="keyword-${index % 5}">\$1</mark>`);
    });

    return highlighted;
}



/**
 * 获取指定范围内匹配的关键词
 */
function getMatchedKeywordsInRange(allMatches: KeywordMatch[], startLine: number, endLine: number): string[] {
    const matchedKeywords = new Set<string>();

    allMatches.forEach(match => {
        match.positions.forEach(pos => {
            if (pos.line >= startLine && pos.line <= endLine) {
                matchedKeywords.add(match.keyword);
            }
        });
    });

    return Array.from(matchedKeywords);
}

/**
 * 使用流式处理读取文件内容
 */
async function readFileWithStream(filePath: string, maxFileSize: number): Promise<{ content: string; lines: string[] }> {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 64 * 1024 }); // 64KB chunks
    let content = '';
    let totalSize = 0;
    const maxChunkSize = maxFileSize;

    return new Promise((resolve, reject) => {
        const chunks: string[] = [];

        stream.on('data', (chunk: string) => {
            totalSize += Buffer.byteLength(chunk, 'utf8');

            // 检查文件大小限制
            if (totalSize > maxChunkSize) {
                stream.destroy();
                reject(new Error(`文件太大，超过 ${maxChunkSize} 字节限制`));
                return;
            }

            chunks.push(chunk);
        });

        stream.on('end', () => {
            content = chunks.join('');
            const lines = content.split('\n');
            resolve({ content, lines });
        });

        stream.on('error', (error) => {
            reject(error);
        });
    });
}

/**
 * 使用流式处理检查文件是否包含关键词（用于大文件预检查）
 */
async function containsKeywordsStream(filePath: string, keywords: string[], caseSensitive: boolean = false): Promise<boolean> {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 64 * 1024 });
    const searchKeywords = caseSensitive ? keywords : keywords.map(k => k.toLowerCase());
    const foundKeywords = new Set<string>();
    let buffer = '';

    return new Promise((resolve, reject) => {
        stream.on('data', (chunk: string) => {
            buffer += chunk;

            // 保留一些重叠以处理跨块的关键词
            const searchText = caseSensitive ? buffer : buffer.toLowerCase();

            // 检查每个关键词
            for (const keyword of searchKeywords) {
                if (searchText.includes(keyword)) {
                    foundKeywords.add(keyword);
                }
            }

            // 如果找到所有关键词，可以提前结束
            if (foundKeywords.size === keywords.length) {
                stream.destroy();
                resolve(true);
                return;
            }

            // 保留缓冲区末尾的一部分，以防关键词跨块分割
            const maxKeywordLength = Math.max(...keywords.map(k => k.length));
            if (buffer.length > maxKeywordLength * 2) {
                buffer = buffer.slice(-maxKeywordLength);
            }
        });

        stream.on('end', () => {
            resolve(foundKeywords.size === keywords.length);
        });

        stream.on('error', (error) => {
            reject(error);
        });
    });
}

/**
 * 格式化文件大小
 */
export function formatFileSize(bytes: number): string {
    if (bytes === 0) {
        return '0 B';
    }
    
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}
