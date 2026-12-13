import java.util.Scanner;

public class Main {
    static boolean passed(double score) {
        return score >= 50.0;
    }

    static double average(double total, int count) {
        return total / count;
    }

    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        double[] scores = new double[4];
        double total = 0;
        for (int i = 0; i < scores.length; i++) {
            scores[i] = input.nextDouble();
            total += scores[i];
        }
        boolean curve = input.nextBoolean();
        int passes = 0;
        for (int i = 0; i < scores.length; i++) {
            if (passed(scores[i])) {
                passes++;
            }
        }
        System.out.println("Average: " + average(total, scores.length));
        System.out.println("Passed: " + passes + " of " + scores.length);
        System.out.println("Curve applied: " + curve);
        System.out.println("One third: " + 1.0 / 3);
        System.out.println("Big: " + 2500000.0 * 4);
    }
}
