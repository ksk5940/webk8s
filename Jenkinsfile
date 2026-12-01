pipeline {
  agent any

  environment {
    DOCKER_REPO  = "ksk5940/webk8s"
    DOCKER_CREDS = "dockerhub-creds"
    GIT_CREDS    = "github-creds"
  }

  options {
    timestamps()
    disableConcurrentBuilds()
  }

  stages {

    stage('Checkout') {
      steps {
        checkout([
          $class: 'GitSCM',
          branches: [[name: '*/main']],
          userRemoteConfigs: [[
            url: 'https://github.com/ksk5940/webk8s.git',
            credentialsId: 'github-creds'
          ]]
        ])
      }
    }

    stage('Generate Version') {
      steps {
        script {
          // Pure Groovy date — works on ALL OS, no bat/sh/wmic/powershell needed
          def now       = new Date()
          env.YEAR      = now.format('yyyy')
          env.MONTH     = now.format('MM')
          env.DAY       = now.format('dd')

          env.VERSION_TAG = "v1.${env.YEAR}.${env.MONTH}.${env.DAY}.${env.BUILD_NUMBER}"
          env.LATEST_TAG  = "latest"

          echo "Generated Version: ${env.VERSION_TAG}"
        }
      }
    }

    stage('Check Docker') {
      steps {
        script {
          if (isUnix()) {
            sh "docker version"
          } else {
            bat "docker version"
          }
        }
      }
    }

    stage('Build Image') {
      steps {
        script {
          if (isUnix()) {
            sh """
              docker build --no-cache \\
                --build-arg APP_VERSION=${env.VERSION_TAG} \\
                -t ${env.DOCKER_REPO}:${env.VERSION_TAG} \\
                -t ${env.DOCKER_REPO}:${env.LATEST_TAG} .
            """
          } else {
            bat """
              docker build --no-cache ^
                --build-arg APP_VERSION=%VERSION_TAG% ^
                -t %DOCKER_REPO%:%VERSION_TAG% ^
                -t %DOCKER_REPO%:%LATEST_TAG% .
            """
          }
        }
      }
    }

    stage('Docker Login') {
      steps {
        withCredentials([usernamePassword(
          credentialsId: 'dockerhub-creds',
          usernameVariable: 'DOCKER_USER',
          passwordVariable: 'DOCKER_PASS'
        )]) {
          script {
            if (isUnix()) {
              sh 'echo "${DOCKER_PASS}" | docker login -u "${DOCKER_USER}" --password-stdin'
            } else {
              bat 'echo %DOCKER_PASS% | docker login -u %DOCKER_USER% --password-stdin'
            }
          }
        }
      }
    }

    stage('Push Image') {
      steps {
        script {
          if (isUnix()) {
            sh """
              docker push ${env.DOCKER_REPO}:${env.VERSION_TAG}
              docker push ${env.DOCKER_REPO}:${env.LATEST_TAG}
            """
          } else {
            bat """
              docker push %DOCKER_REPO%:%VERSION_TAG%
              docker push %DOCKER_REPO%:%LATEST_TAG%
            """
          }
        }
      }
    }

  }

  post {

    success {
      script {
        if (isUnix()) {
          sh """
            docker rmi ${env.DOCKER_REPO}:${env.VERSION_TAG} || true
            docker rmi ${env.DOCKER_REPO}:${env.LATEST_TAG} || true
            docker logout || true
          """
        } else {
          bat """
            docker rmi %DOCKER_REPO%:%VERSION_TAG% || exit /b 0
            docker rmi %DOCKER_REPO%:%LATEST_TAG% || exit /b 0
            docker logout || exit /b 0
          """
        }
      }

      echo "✅ Successfully pushed:"
      echo "   ${env.DOCKER_REPO}:${env.VERSION_TAG}"
      echo "   ${env.DOCKER_REPO}:latest"
    }

    failure {
      echo "❌ Build or Push failed"
    }

  }
}