import { memo, useState, useCallback, useMemo, useEffect } from 'react';
import { View } from 'react-native';
import Section from '../../components/Section';
import SubTitle from '../../components/SubTitle';
import InputItem from '../../components/InputItem';
import Button from '../../components/Button';
import CheckBoxItem from '../../components/CheckBoxItem';
import History from './History';
import { useI18n } from '@/lang';
import { useSettingValue } from '@/store/setting/hook';
import { updateSetting } from '@/core/common';
import { createStyle, toast, openUrl } from '@/utils/tools';
import { dateFormat } from '@/utils/common';
import { useTheme } from '@/store/theme/hook';
import Text from '@/components/common/Text';
import { getSyncHost } from '@/utils/data';
import { testConnection, resetClient } from '@/utils/webdav';
import {
  triggerWebDAVSync,
  manualUploadSettingsAndApis,
  manualDownloadSettingsAndApis,
  manualUploadLists,
  manualDownloadLists,
} from '@/core/sync/webdavSync';
import IsEnable from "@/screens/Home/Views/Setting/settings/Sync/IsEnable.tsx";
import { manualGistUpload, manualGistDownload } from '@/core/sync/gistSync';
import { testGistConnection } from '@/utils/gist';
import { normalizeGistInterval, GIST_DEFAULT_INTERVAL, GIST_MIN_INTERVAL } from '@/core/sync/gistPayload';

const GIST_TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=LX%20Music%20Gist%20Sync';

export default memo(() => {
  const t = useI18n();
  const theme = useTheme();
  const isEnableWebdav = useSettingValue('sync.webdav.enable');
  const isSyncLists = useSettingValue('sync.webdav.syncLists'); // 新增
  const webdavUrl = useSettingValue('sync.webdav.url');
  const webdavUsername = useSettingValue('sync.webdav.username');
  const webdavPassword = useSettingValue('sync.webdav.password');
  const webdavPath = useSettingValue('sync.webdav.path');
  
  const lastSyncTimeLists = useSettingValue('sync.webdav.lastSyncTimeLists');
  const isEnableGist = useSettingValue('sync.gist.enable');
  const gistToken = useSettingValue('sync.gist.token');
  const gistApiRoot = useSettingValue('sync.gist.apiRoot');
  const gistId = useSettingValue('sync.gist.id');
  const isGistAutoUpload = useSettingValue('sync.gist.autoUpload');
  const isGistAutoDownload = useSettingValue('sync.gist.autoDownload');
  const gistInterval = useSettingValue('sync.gist.interval');
  

  const [isTesting, setIsTesting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isUploadingLists, setIsUploadingLists] = useState(false);
  const [isDownloadingLists, setIsDownloadingLists] = useState(false);
  const [host, setHost] = useState('');
  const [isGistBusy, setIsGistBusy] = useState(false);

  useEffect(() => {
    void getSyncHost().then(setHost);
  }, []);

  const lastSyncTimeListsStr = useMemo(() => {
    return lastSyncTimeLists ? dateFormat(lastSyncTimeLists, 'Y-M-D h:m:s') : '从未';
  }, [lastSyncTimeLists]);


  const handleEnableWebDAV = (enable: boolean) => {
    updateSetting({ 'sync.webdav.enable': enable });
    resetClient();
  }

  const handleEnableListSync = (enable: boolean) => {
    updateSetting({ 'sync.webdav.syncLists': enable });
  };

  const handleTestConnection = useCallback(async () => {
    if (isTesting) return;
    setIsTesting(true);
    toast('正在测试连接...');
    try {
      await testConnection();
      toast('连接成功！');
    } catch (error: any) {
      toast(`连接失败: ${error.message}`, 'long');
    } finally {
      setIsTesting(false);
    }
  }, [isTesting]);

  const handleSyncNow = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      await triggerWebDAVSync(true);
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing]);

  const handleUpload = useCallback(async () => {
    if (isUploading) return;
    setIsUploading(true);
    await manualUploadSettingsAndApis();
    setIsUploading(false);
  }, [isUploading]);

  const handleDownload = useCallback(async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    await manualDownloadSettingsAndApis();
    setIsDownloading(false);
  }, [isDownloading]);

  const handleUploadLists = useCallback(async () => {
    if (isUploadingLists) return;
    setIsUploadingLists(true);
    await manualUploadLists();
    setIsUploadingLists(false);
  }, [isUploadingLists]);

  const handleDownloadLists = useCallback(async () => {
    if (isDownloadingLists) return;
    setIsDownloadingLists(true);
    await manualDownloadLists();
    setIsDownloadingLists(false);
  }, [isDownloadingLists]);


  const handleGistAction = async (action: () => Promise<void>) => {
    if (isGistBusy) return;
    setIsGistBusy(true);
    try {
      await action();
    } finally {
      setIsGistBusy(false);
    }
  };

  const handleWebdavSettingChanged = (key: keyof LX.AppSetting) => (text: string, callback: (value: string) => void) => {
    updateSetting({ [key]: text });
    resetClient();
    callback(text);
  };

  return (
    <Section title={t('setting_sync')}>
      {/* GitHub Gist 同步 */}
      <SubTitle title="GitHub Gist 同步">
        <CheckBoxItem
          check={isEnableGist}
          label="启用 GitHub Gist 同步"
          onChange={enable => updateSetting({ 'sync.gist.enable': enable })}
        />
        <View style={{ opacity: isEnableGist ? 1 : 0.5 }}>
          <View style={styles.btnRow}>
            <Button onPress={() => void openUrl(GIST_TOKEN_URL)}>
              ① 创建密钥（打开网页）
            </Button>
            <Button
              onPress={() => void handleGistAction(testGistConnection)}
              disabled={!isEnableGist || !gistToken || isGistBusy}
            >
              {isGistBusy ? '请稍候...' : '② 测试连接'}
            </Button>
          </View>

          <Text style={styles.tipText} size={12} color={theme['c-font-label']}>
            创建时勾选 gist 权限，把生成的 token 填入下方。
          </Text>
          <InputItem
            label="Token"
            value={gistToken}
            onChanged={(text, callback) => { updateSetting({ 'sync.gist.token': text }); callback(text) }}
            placeholder="ghp_..."
            secureTextEntry
            editable={isEnableGist}
          />
          <InputItem
            label="加速源（可选）"
            value={gistApiRoot}
            onChanged={(text, callback) => { updateSetting({ 'sync.gist.apiRoot': text }); callback(text) }}
            placeholder="留空直连 https://api.github.com，例如 https://gh-proxy.org/https://api.github.com"
            editable={isEnableGist}
          />
          <Text style={styles.tipText} size={12} color={theme['c-font-label']}>
            加速源不可用时自动回退直连；需支持转发 Authorization 请求头与 JSON body。
          </Text>
          <InputItem
            label="Gist ID"
            value={gistId}
            onChanged={(text, callback) => { updateSetting({ 'sync.gist.id': text }); callback(text) }}
            placeholder="留空则自动复用已有的私有 Gist，没有时新建"
            editable={isEnableGist}
          />

          <CheckBoxItem
            check={isGistAutoUpload}
            label="自动上传歌单、配置与音源"
            onChange={enable => updateSetting({ 'sync.gist.autoUpload': enable })}
            disabled={!isEnableGist}
          />
          <CheckBoxItem
            check={isGistAutoDownload}
            label="自动下载歌单、配置与音源"
            onChange={enable => updateSetting({ 'sync.gist.autoDownload': enable })}
            disabled={!isEnableGist}
          />
          <InputItem
            label={`同步间隔（分钟，最小 ${GIST_MIN_INTERVAL}）`}
            value={String(gistInterval)}
            onChanged={(text, callback) => {
              const value = normalizeGistInterval(Number(text))
              updateSetting({ 'sync.gist.interval': value })
              callback(String(value))
            }}
            placeholder={String(GIST_DEFAULT_INTERVAL)}
            keyboardType="numeric"
            editable={isEnableGist && (isGistAutoUpload || isGistAutoDownload)}
          />

          <Text style={styles.tipText} size={12} color={theme['c-font-label']}>
            手动上传
          </Text>
          <View style={styles.btnRow}>
            <Button
              onPress={() => void handleGistAction(() => manualGistUpload('config'))}
              disabled={!isEnableGist || !gistToken || isGistBusy}
            >
              上传配置与音源
            </Button>
            <Button
              onPress={() => void handleGistAction(() => manualGistUpload('lists'))}
              disabled={!isEnableGist || !gistToken || isGistBusy}
            >
              上传歌单
            </Button>
          </View>

          <Text style={styles.tipText} size={12} color={theme['c-font-label']}>
            手动下载
          </Text>
          <View style={styles.btnRow}>
            <Button
              onPress={() => void handleGistAction(() => manualGistDownload('config'))}
              disabled={!isEnableGist || !gistToken || isGistBusy}
            >
              下载配置与音源
            </Button>
            <Button
              onPress={() => void handleGistAction(() => manualGistDownload('lists'))}
              disabled={!isEnableGist || !gistToken || isGistBusy}
            >
              下载歌单
            </Button>
          </View>

          <Text style={styles.tipText} size={12} color={theme['c-font-label']}>
            自动同步按文件时间戳判断：远端较新且开启自动下载时覆盖本地，本地有差异且开启自动上传时上传。Token 不会写入 Gist。
          </Text>
        </View>
      </SubTitle>

      {/* WebDAV 设置部分 */}
      <SubTitle title="WebDAV 同步">
        <CheckBoxItem
          check={isEnableWebdav}
          label="启用 WebDAV 同步"
          onChange={handleEnableWebDAV}
        />
        <View style={{ opacity: isEnableWebdav ? 1 : 0.5 }}>
          <CheckBoxItem
            check={isSyncLists}
            label="自动同步歌单"
            onChange={handleEnableListSync}
            disabled={!isEnableWebdav}
          />
        </View>

        <View style={{ opacity: isEnableWebdav ? 1 : 0.5 }}>
          <InputItem
            label="服务器地址"
            value={webdavUrl}
            onChanged={handleWebdavSettingChanged('sync.webdav.url')}
            placeholder="https://example.com/webdav"
            editable={isEnableWebdav}
          />
          <InputItem
            label="用户名"
            value={webdavUsername}
            onChanged={handleWebdavSettingChanged('sync.webdav.username')}
            placeholder="请输入用户名"
            editable={isEnableWebdav}
          />
          <InputItem
            label="密码"
            value={webdavPassword}
            onChanged={handleWebdavSettingChanged('sync.webdav.password')}
            placeholder="请输入密码"
            secureTextEntry
            editable={isEnableWebdav}
          />
          <InputItem
            label="同步路径"
            value={webdavPath}
            onChanged={handleWebdavSettingChanged('sync.webdav.path')}
            placeholder="例如: /LX_Music/"
            editable={isEnableWebdav && !isSyncing}
          />

          <View style={styles.btnRow}>
            <Button onPress={handleTestConnection} disabled={!isEnableWebdav || isTesting}>
              {isTesting ? '测试中...' : '测试连接'}
            </Button>
            <Button onPress={handleSyncNow} disabled={!isEnableWebdav || isSyncing}>
              {isSyncing ? '同步中...' : '立即同步歌单'}
            </Button>
          </View>

          <View style={styles.btnRow}>
            <Button onPress={handleUpload} disabled={!isEnableWebdav || isUploading}>
              {isUploading ? '上传中...' : '上传设置与音源'}
            </Button>
            <Button onPress={handleDownload} disabled={!isEnableWebdav || isDownloading}>
              {isDownloading ? '下载中...' : '下载设置与音源'}
            </Button>
          </View>

          <View style={styles.btnRow}>
            <Button onPress={handleUploadLists} disabled={!isEnableWebdav || isUploadingLists}>
              {isUploadingLists ? '上传中...' : '上传歌单'}
            </Button>
            <Button onPress={handleDownloadLists} disabled={!isEnableWebdav || isDownloadingLists}>
              {isDownloadingLists ? '下载中...' : '下载歌单'}
            </Button>
          </View>

          <Text style={styles.lastSyncText} size={12} color={theme['c-font-label']}>
            上次歌单同步时间: {lastSyncTimeListsStr}
          </Text>
        </View>
      </SubTitle>

      {/* 原有的同步功能 */}
      <IsEnable host={host} setHost={setHost} />
      <History setHost={setHost} />
    </Section>
  );
});

const styles = createStyle({
  btnRow: {
    flexDirection: 'row',
    paddingLeft: 25,
    marginTop: 5,
    marginBottom: 10,
  },
  lastSyncText: {
    paddingLeft: 25,
    marginTop: 5,
  },
  tipText: {
    paddingLeft: 25,
    marginBottom: 10,
  },
});
