pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  environment {
    DOCKER_IMAGE = "cloudops:${BUILD_NUMBER}"
    VERIFY_CONTAINER = "cloudops-verify-${BUILD_NUMBER}"
    VERIFY_PORT = "13000"
    CI = "true"
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Install Dependencies') {
      steps {
        bat '''
          if exist package-lock.json (
            call npm ci --no-audit --no-fund
          ) else (
            call npm install --no-audit --no-fund
          )
        '''
      }
    }

    stage('TypeScript Validation') {
      steps {
        bat 'call npm run lint'
      }
    }

    stage('Application Build') {
      steps {
        bat 'call npm run build'
      }
    }

    stage('Automated Tests') {
      steps {
        bat 'call npm test'
      }
    }

    stage('Docker Image Build') {
      steps {
        bat '''
          docker --version
          docker build -t "%DOCKER_IMAGE%" -t cloudops:latest .
        '''
      }
    }

    stage('Docker Image Verification') {
      steps {
        bat '''
          docker image inspect "%DOCKER_IMAGE%" > NUL
          docker rm -f "%VERIFY_CONTAINER%" > NUL 2>&1 || exit /b 0
          docker run -d --name "%VERIFY_CONTAINER%" -p "%VERIFY_PORT%:3000" -e NODE_ENV=production -e PORT=3000 "%DOCKER_IMAGE%"
          powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(30); $healthy = $false; while ((Get-Date) -lt $deadline) { try { $h = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:%VERIFY_PORT%/api/health' -TimeoutSec 3; $m = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:%VERIFY_PORT%/metrics' -TimeoutSec 3; if ($h.StatusCode -eq 200 -and $m.StatusCode -eq 200 -and $m.Content -match 'cloudops_host_cpu_percent') { $healthy = $true; break } } catch {}; Start-Sleep -Seconds 2 }; if (-not $healthy) { docker logs '%VERIFY_CONTAINER%'; exit 1 }"
        '''
      }
    }

    stage('Deployment Preparation') {
      steps {
        bat '''
          powershell -NoProfile -Command "$meta = @{ image = '%DOCKER_IMAGE%'; buildNumber = '%BUILD_NUMBER%'; gitCommit = '%GIT_COMMIT%'; gitBranch = '%GIT_BRANCH%'; timestamp = (Get-Date -Format 'o') } | ConvertTo-Json; Set-Content -Path 'build-metadata.json' -Value $meta"
        '''
        archiveArtifacts artifacts: 'build-metadata.json,docker-compose.yml,infra/aws/deploy-ec2.sh,infra/prometheus/*,infra/grafana/**/*', fingerprint: true, allowEmptyArchive: false
      }
    }

    stage('EC2 Deploy (Optional)') {
      when {
        allOf {
          expression { env.ENABLE_EC2_DEPLOY == 'true' }
          expression { env.EC2_HOST != null && env.EC2_HOST.trim() != '' }
        }
      }
      steps {
        echo "EC2 deployment requested for host ${env.EC2_HOST} using image ${env.DOCKER_IMAGE}."
        bat 'powershell -NoProfile -Command "if (-not $env:EC2_SSH_KEY) { Write-Error \'EC2_SSH_KEY credential is required for automated EC2 deployment.\'; exit 1 }"'
      }
    }
  }

  post {
    always {
      bat 'docker rm -f "%VERIFY_CONTAINER%" > NUL 2>&1 || exit /b 0'
      echo "Build ${BUILD_NUMBER}: ${currentBuild.currentResult}"
    }
    success {
      echo 'CloudOps CI pipeline completed successfully.'
    }
    failure {
      echo 'CloudOps CI pipeline failed. Review stage console output.'
    }
  }
}
