module.exports = {
  apps: [
    {
      name: 'tradeos_web',
      script: 'server.js',
      cwd: '/var/www/tradeos',
      node_args: '--max-old-space-size=2400',
      max_memory_restart: '2600M',
      restart_delay: 3000,
      watch: false,
      env: {
        NODE_ENV: 'production',
        PORT: 5050,
        NODE_PATH: '/var/www/tradeos/tradeos2/php_crawler_module/node_modules'
      }
    },
    {
      name: 'tradeos_live_crawler',
      script: 'crawler_rotator.js',
      cwd: '/var/www/tradeos',
      node_args: '--max-old-space-size=512',
      max_memory_restart: '600M',
      restart_delay: 5000,
      watch: false,
      env: {
        NODE_PATH: '/var/www/tradeos/tradeos2/php_crawler_module/node_modules'
      }
    },
    {
      name: 'tradeos_awarded_crawler',
      script: 'gem_state_awarded_harvester.js',
      cwd: '/var/www/tradeos',
      node_args: '--max-old-space-size=768',
      max_memory_restart: '900M',
      restart_delay: 10000,
      watch: false,
      env: {
        NODE_PATH: '/var/www/tradeos/tradeos2/php_crawler_module/node_modules'
      }
    }
  ]
};
