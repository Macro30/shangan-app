const { withAppBuildGradle } = require('@expo/config-plugins');

module.exports = (config, props) => {
  return withAppBuildGradle(config, (config) => {
    const { storeFile, storePassword, keyAlias, keyPassword } = props;

    // 拼接签名配置
    const signingText = `
signingConfigs {
    release {
        storeFile file("${storeFile}")
        storePassword "${storePassword}"
        keyAlias "${keyAlias}"
        keyPassword "${keyPassword}"
    }
}
buildTypes {
    release {
        signingConfig signingConfigs.release
    }
}
`;

    // 简单判断，避免重复插入
    if (!config.modResults.contents.includes('signingConfigs.release')) {
      // 插到 android 块末尾附近，一般放在 buildTypes 区域
      config.modResults.contents = config.modResults.contents.replace(
        /buildTypes\s*\{/,
        `signingConfigs {
    release {
        storeFile file("${storeFile}")
        storePassword "${storePassword}"
        keyAlias "${keyAlias}"
        keyPassword "${keyPassword}"
    }
}
buildTypes {`
      );
    }
    return config;
  });
};