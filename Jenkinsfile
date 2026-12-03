pipeline {
  agent any
  options { timestamps(); disableConcurrentBuilds() }
  environment {
    DOCKER_IMAGE = "cloudops:${BUILD_NUMBER}"
  }
  stages {
    stage('Checkout') { steps { checkout scm } }
    stage('Install') { steps { sh 'npm install --no-audit --no-fund' } }
    stage('Type Check') { steps { sh 'npm run lint' } }
    stage('Build') { steps { sh 'npm run build' } }
    stage('Docker Build') {
      when { expression { fileExists('Dockerfile') } }
      steps { sh 'docker build -t "$DOCKER_IMAGE" .' }
    }
  }
  post {
    success { echo 'CloudOps CI pipeline completed successfully.' }
    failure { echo 'CloudOps CI pipeline failed. Review the stage logs.' }
    always { echo "Build ${BUILD_NUMBER}: ${currentBuild.currentResult}" }
  }
}
